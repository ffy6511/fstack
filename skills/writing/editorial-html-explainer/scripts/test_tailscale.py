"""Serve traffic requires the configured host and the owner's identity on every route."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch

import serve_comments as preview


class ServeTest(unittest.TestCase):
    def test_private_library(self):
        with TemporaryDirectory() as temp, patch.dict(os.environ, XDG_DATA_HOME=temp):
            path = Path(temp).resolve() / "test.html"
            path.write_bytes((preview.ASSETS / "scaffold.html").read_bytes())
            with preview.make_server(path) as server, patch.object(preview, "PORT", 0):
                worker = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
                worker.start()
                try:
                    self.check_routes(server)
                finally:
                    server.shutdown()

    def check_routes(self, server):
        host = "reader.example.ts.net"
        login = "reader@example.org"
        user = {"Host": host, "Tailscale-User-Login": login, "X-Forwarded-Proto": "https"}
        token = server.route.split("/")[2]

        def request(route, headers, post=False):
            client = HTTPConnection(server.host, timeout=3)
            try:
                if post:
                    headers = {"Origin": "https://" + host, "X-Editorial-Token": token,
                               "Content-Type": "application/json", **headers}
                client.request("POST" if post else "GET", route, "{}" if post else None, headers)
                response = client.getresponse()
                return response.status, response.read()
            finally:
                client.close()

        config = preview.library_root() / "tailscale.json"
        config.write_text(json.dumps(dict(host=host, login=login)))
        self.assertEqual(request("/", user)[0], 404)  # disposable ports stay private
        preview.PORT = server.server_port
        code, page = request("/", user)
        self.assertEqual(code, 200)
        self.assertIn(b"data-library-home", page)
        asset = "/editorial/" + token + "/assets/comments.js"
        self.assertIn(asset.encode(), page)
        self.assertEqual(request(server.route, user)[0], 200)
        self.assertEqual(request(asset, user)[0], 200)
        for route in ("/library", "/threads", "/notes", "/position"):
            self.assertEqual(request(route, user, True)[0], 200)
        for bad in ({"Host": host}, dict(user, Host="other.example.ts.net"),
                    dict(user, Host=server.host), {**user, "Tailscale-User-Login": "guest@example.org"}):
            for route in ("/", server.route, asset):
                self.assertEqual(request(route, bad)[0], 404)
            self.assertEqual(request("/library", bad, True)[0], 403)
        self.assertEqual(request("/library", dict(user, Origin="https://other.example.ts.net"), True)[0], 403)
        self.assertEqual(request("/notes", {**user, "X-Editorial-Token": "0"*48}, True)[0], 403)
        self.assertEqual(request("/", {})[0], 404)
        self.assertEqual(request(server.route, {})[0], 200)
        self.assertEqual(request("/library", {"Origin": "http://" + server.host}, True)[0], 200)
        config.unlink()
        self.assertEqual(request(server.route, user)[0], 404)
