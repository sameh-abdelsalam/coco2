#!/usr/bin/env python3
"""Stand-ins for the outside services of the staging copy, on loopback only: Meta's Graph API (8196),
the picture storage (8197, S3 style PUT/DELETE) and a mail server (1025). Nothing leaves the server:
every message is written to /var/lib/coco-staging/out/, where a tester reads the codes."""
import itertools, json, os, socketserver, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

OUT = "/var/lib/coco-staging/out"
PICTURES = "/var/lib/coco-staging/pictures"
TEMPLATES = "/var/lib/coco-staging/templates.json"
lock = threading.Lock()
ids = itertools.count(int(time.time()))


def note(name, row):
    with lock, open(os.path.join(OUT, name), "a", encoding="utf-8") as f:
        f.write(json.dumps({"at": time.strftime("%FT%T"), **row}, ensure_ascii=False) + "\n")


def templates():
    try:
        with open(TEMPLATES, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return []


class Base(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def body(self):
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def answer(self, code, data=b"", kind="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)


class Graph(Base):
    def do_POST(self):
        raw = self.body().decode("utf-8", "replace")
        try:
            row = json.loads(raw)
        except ValueError:
            row = raw
        if self.path.split("?")[0].endswith("/message_templates"):
            # Meta's review: every template is approved at once.
            name = parse_qs(urlsplit(self.path).query).get("name", [""])[0]
            with lock:
                kept = [t for t in templates() if t["name"] != (name or row["name"])]
                if self.command == "POST":
                    kept.append({**row, "id": str(next(ids)), "status": "APPROVED"})
                with open(TEMPLATES, "w", encoding="utf-8") as f:
                    json.dump(kept, f, ensure_ascii=False)
            return self.answer(200, b'{"success":true,"status":"APPROVED"}')
        mid = f"wamid.staging.{next(ids)}"
        note("whatsapp.jsonl", {"id": mid, "path": self.path.split("?")[0], "body": row})
        self.answer(200, json.dumps({"success": True, "messages": [{"id": mid}]}).encode())

    def do_GET(self):
        rows = templates() if self.path.split("?")[0].endswith("/message_templates") else []
        self.answer(200, json.dumps({"data": rows}).encode())

    do_DELETE = do_POST


class Pictures(Base):
    def file(self):
        p = os.path.normpath(os.path.join(PICTURES, self.path.split("?")[0].lstrip("/")))
        return p if p.startswith(PICTURES + os.sep) else None

    def do_PUT(self):
        data, p = self.body(), self.file()
        if not p:
            return self.answer(400)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)
        self.answer(200)

    def do_DELETE(self):
        p = self.file()
        if p and os.path.isfile(p):
            os.remove(p)
        self.answer(204)

    def do_GET(self):
        p = self.file()
        if not p or not os.path.isfile(p):
            return self.answer(404)
        with open(p, "rb") as f:
            self.answer(200, f.read(), "application/octet-stream")

    do_HEAD = do_GET


class Mail(socketserver.StreamRequestHandler):
    def say(self, s):
        self.wfile.write(s.encode() + b"\r\n")

    def handle(self):
        self.say("220 staging")
        to = []
        while line := self.rfile.readline():
            word = line.strip().upper()
            if word.startswith(b"RCPT"):
                to.append(line.decode("utf-8", "replace").strip()[8:])
            if word == b"DATA":
                self.say("354 go on")
                text = b""
                while (row := self.rfile.readline()) and row != b".\r\n":
                    text += row
                note("mail.jsonl", {"to": to, "mail": text.decode("utf-8", "replace")})
                to = []
            if word == b"QUIT":
                return self.say("221 bye")
            self.say("250 ok")


class MailServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PICTURES, exist_ok=True)
    for srv in (ThreadingHTTPServer(("127.0.0.1", 8197), Pictures), MailServer(("127.0.0.1", 1025), Mail)):
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1", 8196), Graph).serve_forever()
