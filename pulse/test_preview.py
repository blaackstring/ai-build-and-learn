import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from playwright.sync_api import sync_playwright

with TemporaryDirectory() as temp:
    # Never touch the owner's database in a test.
    os.environ["PULSE_DB"] = str(Path(temp)/"test.sqlite3")
    os.environ.pop("PULSE_KEY", None)
    import server
    with TestClient(server.app) as client:
        def create(name):
            r = client.post("/profiles", json={"name": name})
            assert r.status_code == 201, r.text
            return r.json()

        def auth(profile):
            return {"Authorization": "Bearer "+profile["key"]}

        a, b = create("Shahan"), create("Aisha")
        assert a["id"] != b["id"] and a["key"] != b["key"]
        assert client.post("/pair",headers=auth(a)).json()["id"] == a["id"]
        assert client.post("/status",json={"category":"Coding"}).status_code == 403
        assert client.post("/status",headers=auth(a),json={"id":b["id"],"category":"Gaming"}).status_code == 403
        assert client.post("/insight",headers=auth(a),json={"id":b["id"]}).status_code == 403
        assert client.get("/profiles/not-found").status_code == 404
        with client.websocket_connect("/live/"+a["id"]) as wa, client.websocket_connect("/live/"+b["id"]) as wb:
            assert wa.receive_json()["records"] == []
            assert wb.receive_json()["records"] == []
            assert client.post("/status",headers=auth(a),json={"category":"Coding","auto":True}).is_success
            sa = wa.receive_json()
            assert sa["id"] == a["id"] and sa["records"][0]["category"] == "Coding"
            assert client.post("/status",headers=auth(b),json={"category":"Studying","auto":True}).is_success
            sb = wb.receive_json()
            assert sb["id"] == b["id"] and sb["records"][0]["category"] == "Studying"
        state = client.get("/profiles/"+a["id"]).json()
        assert state["records"][-1]["category"] == "Coding"
        assert "key" not in state and a["key"] not in json.dumps(state)
        with server.database() as db:
            assert db.execute("SELECT key_hash FROM profiles WHERE id=?",(a["id"],)).fetchone()[0] == server.digest(a["key"])
        with patch("server.time.time",return_value=state["expires"]+1):
            assert not client.get("/profiles/"+a["id"]).json()["active"]
        # Manual override is local to the profile.
        assert client.post("/status",headers=auth(a),json={"id":a["id"],"category":"Meeting"}).is_success
        assert client.post("/status",headers=auth(a),json={"category":"Browsing","auto":True}).json()["override"] is True
        assert client.post("/status",headers=auth(b),json={"category":"Browsing","auto":True}).json()["ok"]
        assert client.post("/status",headers=auth(a),json={"category":"Resume"}).is_success
        assert not client.get("/profiles/"+a["id"]).json()["active"]
        server.init_db()
        assert client.post("/pair",headers=auth(a)).json()["id"] == a["id"]
        # Verify zero-DB multi-user persistence across simulated Render rebuilds (PULSE_SECRET & PULSE_ID/PULSE_KEY).
        with patch.dict(os.environ, {"PULSE_SECRET": "test-render-secret", "PULSE_NAME": "Fallback"}):
            u1 = create("Shahan")
            u2 = create("Aisha Khan ???")
            assert 26 <= len(u1["key"]) <= 106 and 26 <= len(u2["key"]) <= 106
            with server.database() as db:
                db.execute("DELETE FROM profiles WHERE id IN (?,?)", (u1["id"], u2["id"]))
            assert client.post("/pair", headers=auth(u1)).json() == {"id": u1["id"], "name": "Shahan"}
            assert client.post("/pair", headers=auth(u2)).json() == {"id": u2["id"], "name": "Aisha Khan ???"}
            assert client.post("/status", headers=auth(u1), json={"category": "Coding", "auto": True}).is_success
            assert client.get("/profiles/" + u1["id"]).json()["records"][0]["category"] == "Coding"
        with patch.dict(os.environ, {"PULSE_KEY": "pulse_persistent_owner_key_123456", "PULSE_ID": "eSLe6dEwFMLNAQ8j", "PULSE_NAME": "Shahan"}):
            server.init_db()
            assert client.post("/pair", headers={"Authorization": "Bearer pulse_persistent_owner_key_123456"}).json()["id"] == "eSLe6dEwFMLNAQ8j"

        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            page = browser.new_page(viewport={"width":1340,"height":900})
            errors=[]
            page.on("pageerror", lambda e: errors.append(str(e)))
            sockets=[]
            def socket(ws):
                profile_id = ws.url.split("/")[-1]
                sockets.append((ws,profile_id))
                ws.send(json.dumps(client.get("/profiles/"+profile_id).json()))
            page.route_web_socket("**/live/*", socket)
            def route(r):
                req=r.request
                res=client.request(req.method,req.url,headers=req.headers,content=req.post_data)
                r.fulfill(status=res.status_code,body=res.content,content_type=res.headers["content-type"])
                if req.method=="POST" and req.url.endswith("/status") and res.is_success:
                    for ws,profile_id in sockets:
                        ws.send(json.dumps(client.get("/profiles/"+profile_id).json()))
            page.route("**/*",route)
            page.goto("http://localhost:8765/")
            page.wait_for_selector("#flag:text-is('Demo preview')")
            page.screenshot(path="preview.png")
            page.click("#new-profile")
            page.fill("#display-name","Demo Creator")
            page.click("#create")
            page.wait_for_selector("#setup-done")
            link=page.input_value("#public-link")
            key=page.input_value("#issued-key")
            assert key.startswith("pulse_") and key not in link
            page.screenshot(path="profile-setup.png")
            page.click("#open-created")
            page.wait_for_selector("#flag:text-is('Offline')")
            assert page.inner_text("#who")=="Demo Creator is"
            assert page.inner_text("#title")=="Offline"
            page.click("#edit")
            page.select_option("#choice","Studying")
            page.click("#save")
            page.wait_for_selector("#title:text-is('Studying')")
            page.screenshot(path="profile-preview.png")
            page.set_viewport_size({"width":375,"height":800})
            assert page.evaluate("document.body.scrollWidth")==375
            page.goto("http://localhost:8765/")
            page.click("#open-profile")
            page.fill("#pair-key","wrong-key")
            page.click("#pair")
            page.wait_for_selector("#setup-msg:text-is('Check your pairing key for this profile')")
            page.fill("#pair-key",key)
            page.click("#pair")
            page.wait_for_selector("#title:text-is('Studying')")
            assert page.url==link and key not in page.url
            assert page.input_value("#key")==key
            # Verify Listening, Watching, and Spotify music banner (live + background + mobile).
            assert client.post("/status",headers=auth(a),json={"category":"Listening","auto":True,"app":"Spotify","music":{"playing":True,"source":"Spotify","track":"Blinding Lights - The Weeknd"}}).is_success
            page.goto("http://localhost:8765/?u="+a["id"])
            page.wait_for_selector("#title:text-is('Listening')")
            page.wait_for_selector("#music-banner:not([hidden])")
            assert page.inner_text("#music-source")=="SPOTIFY"
            assert page.inner_text("#music-title")=="Blinding Lights - The Weeknd"
            assert client.post("/status",headers=auth(a),json={"category":"Coding","auto":True,"app":"VS Code","music":{"playing":True,"source":"Spotify","track":"Midnight Coding"}}).is_success
            page.reload()
            page.wait_for_selector("#title:text-is('Coding')")
            assert page.inner_text("#music-ctx")=="While Coding"
            assert page.inner_text("#music-title")=="Midnight Coding"
            page.set_viewport_size({"width":375,"height":800})
            assert page.evaluate("document.body.scrollWidth")==375
            assert client.post("/status",headers=auth(a),json={"category":"Watching","auto":True,"app":"Watching YouTube"}).is_success
            page.reload()
            page.wait_for_selector("#title:text-is('Watching')")
            assert not page.is_hidden("#music-banner")
            assert page.inner_text("#music-ctx") in ("Standby","Tap to play","Tap anywhere to play","Tap anywhere for sound","Chill synth","Playing preview")
            # Verify music search & category drawer works offline/mobile without overflow.
            page.click("#music-browse")
            page.wait_for_selector("#music-drawer:not([hidden])")
            page.click("#music-cats button[data-cat='Focus Synth']")
            page.wait_for_selector(".track-card")
            if page.inner_text("#music-ctx") != "Chill synth":
                page.click(".track-card .track-play")
            page.wait_for_selector("#music-ctx:text-is('Chill synth')")
            assert page.evaluate("document.body.scrollWidth")==375
            assert not errors, errors
            browser.close()
    print("PASS: isolated profiles, key ownership, sockets, expiration, override, database, self-service UI, Spotify/YouTube categories, music banner and mobile layout")


