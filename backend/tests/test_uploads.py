import uuid

from app.services import storage_service
from tests.conftest import FESTIVAL_ID, headers


def _setup(fake_db, monkeypatch):
    for f in fake_db.tables.setdefault("festivals", []):
        if f["id"] == FESTIVAL_ID:
            f.update(name="Vinayaka Chavithi", year=2026)
    expense = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "reference": "EX-ABC123"}
    fake_db.tables.setdefault("expenses", []).append(expense)
    calls = {}

    async def fake_upload(settings, filename, mime_type, content, *, folder_path, context=""):
        calls.update(filename=filename, folder_path=folder_path, size=len(content), context=context)
        return storage_service.StoredFile("cld:image:vinayaka-finance/x/bill-1:jpg", filename, mime_type, len(content))

    async def fake_download(settings, file_id):
        calls["downloaded"] = file_id
        return b"\xff\xd8jpeg"

    monkeypatch.setattr(storage_service, "upload_file", fake_upload)
    monkeypatch.setattr(storage_service, "download_file", fake_download)
    return expense, calls


def test_upload_files_into_festival_and_type_folders(client, fake_db, monkeypatch):
    expense, calls = _setup(fake_db, monkeypatch)
    response = client.post(
        "/api/v1/uploads",
        headers=headers("member-token"),
        data={"entity_type": "expense", "entity_id": expense["id"]},
        files={"file": ("bill/photo.jpg", b"\xff\xd8jpeg", "image/jpeg")},
    )
    assert response.status_code == 201, response.text
    assert calls["folder_path"] == ["Vinayaka Chavithi 2026", "expenses"]
    assert "EX-ABC123" in calls["context"]
    assert response.json()["drive_file_id"].startswith("cld:image:")
    assert "EX-ABC123" in calls["filename"] and "/" not in calls["filename"]
    assert response.json()["file_name"] == "bill photo.jpg"


def test_file_is_served_only_inside_its_festival(client, fake_db, monkeypatch):
    expense, calls = _setup(fake_db, monkeypatch)
    mine = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "drive_file_id": "d-1", "file_name": "bill.jpg", "mime_type": "image/jpeg"}
    other = {"id": str(uuid.uuid4()), "festival_id": str(uuid.uuid4()), "drive_file_id": "d-2", "file_name": "x.jpg", "mime_type": "image/jpeg"}
    fake_db.tables.setdefault("file_attachments", []).extend([mine, other])
    ok = client.get(f"/api/v1/uploads/{mine['id']}/file", headers=headers("member-token"))
    assert ok.status_code == 200
    assert ok.headers["content-type"] == "image/jpeg" and ok.content == b"\xff\xd8jpeg"
    assert client.get(f"/api/v1/uploads/{other['id']}/file", headers=headers("member-token")).status_code == 404
    assert calls["downloaded"] == "d-1"


def test_storage_status_is_admin_only(client, monkeypatch):
    async def fake_status(settings):
        return {"configured": True, "connected": True, "used_bytes": 1, "limit_bytes": 15 * 1024**3}

    monkeypatch.setattr(storage_service, "storage_status", fake_status)
    assert client.get("/api/v1/uploads/storage", headers=headers("member-token")).status_code == 403
    assert client.get("/api/v1/uploads/storage", headers=headers()).json()["connected"] is True


def test_not_configured_message(client, fake_db):
    expense = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "reference": "EX-1"}
    fake_db.tables.setdefault("expenses", []).append(expense)
    response = client.post(
        "/api/v1/uploads",
        headers=headers(),
        data={"entity_type": "expense", "entity_id": expense["id"]},
        files={"file": ("a.jpg", b"x", "image/jpeg")},
    )
    assert response.status_code == 503


def test_signature_matches_cloudinary_docs_example():
    # Example from Cloudinary's "Generating authentication signatures" guide.
    params = {"eager": "w_400,h_300,c_pad|w_260,h_200,c_crop", "public_id": "sample_image", "timestamp": 1315060510}
    assert storage_service.sign(params, "abcd") == "bfd09f95f331f558cbd1320e67aa8d488770583e"


def test_cloudinary_upload_and_download(monkeypatch):
    import asyncio
    from urllib.parse import parse_qs, urlparse

    import httpx

    from app.core.config import Settings

    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/upload"):
            seen["upload_path"] = request.url.path
            body = request.content.decode("latin-1")
            for field in ("api_key", "signature", "timestamp", "folder", "public_id", "type"):
                assert f'name="{field}"' in body, field
            assert "private" in body and "vinayaka-finance/vinayaka-chavithi-2026/expenses" in body
            return httpx.Response(200, json={"public_id": "vinayaka-finance/vinayaka-chavithi-2026/expenses/bill-abc", "format": "jpg", "bytes": 4})
        if request.url.path.endswith("/download"):
            seen["download_query"] = parse_qs(urlparse(str(request.url)).query)
            return httpx.Response(200, content=b"\xff\xd8ok")
        return httpx.Response(404)

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **{k: v for k, v in kw.items() if k != "follow_redirects"}))
    settings = Settings(cloudinary_url="cloudinary://123456:s3cret@demo-cloud")

    async def run():
        stored = await storage_service.upload_file(settings, "bill.jpg", "image/jpeg", b"\xff\xd8ab", folder_path=["Vinayaka Chavithi 2026", "expenses"])
        assert stored.key == "cld:image:vinayaka-finance/vinayaka-chavithi-2026/expenses/bill-abc:jpg"
        assert await storage_service.download_file(settings, stored.key) == b"\xff\xd8ok"

    asyncio.run(run())
    assert seen["upload_path"] == "/v1_1/demo-cloud/image/upload"
    q = seen["download_query"]
    assert q["type"] == ["private"] and q["format"] == ["jpg"] and q["api_key"] == ["123456"]
    params = {k: v[0] for k, v in q.items() if k not in ("api_key", "signature")}
    assert q["signature"][0] == storage_service.sign(params, "s3cret")
    assert int(q["expires_at"][0]) > int(q["timestamp"][0])


def test_pdf_goes_to_raw_and_bad_url_is_rejected(monkeypatch):
    import asyncio

    import httpx

    from app.core.config import Settings
    from app.core.exceptions import AppError

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1_1/c/raw/upload"
        return httpx.Response(200, json={"public_id": "vinayaka-finance/f/expenses/bill-x.pdf", "bytes": 9})

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    stored = asyncio.run(storage_service.upload_file(Settings(cloudinary_url="cloudinary://k:s@c"), "bill.pdf", "application/pdf", b"%PDF-1", folder_path=["f", "expenses"]))
    assert stored.key.startswith("cld:raw:") and stored.key.endswith(":pdf")
    try:
        storage_service.credentials(Settings(cloudinary_url="https://wrong"))
        raise AssertionError("expected an error")
    except AppError as exc:
        assert "cloudinary://" in exc.message


def test_delete_attachment_uploader_or_admin(client, fake_db, monkeypatch):
    from tests.conftest import USERS

    deleted_keys = []

    async def fake_delete(settings, key):
        deleted_keys.append(key)

    monkeypatch.setattr(storage_service, "delete_file", fake_delete)
    member_id = USERS["member-token"]["id"]
    treasurer_token = next(t for t, u in USERS.items() if u["role"] == "treasurer")
    mine = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "drive_file_id": "cld:image:a:jpg", "uploaded_by": member_id}
    others = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "drive_file_id": "cld:image:b:jpg", "uploaded_by": USERS["admin-token"]["id"]}
    elsewhere = {"id": str(uuid.uuid4()), "festival_id": str(uuid.uuid4()), "drive_file_id": "cld:image:c:jpg", "uploaded_by": member_id}
    fake_db.tables.setdefault("file_attachments", []).extend([mine, others, elsewhere])

    # someone else's file: not allowed unless admin
    assert client.delete(f"/api/v1/uploads/{others['id']}", headers=headers("member-token")).status_code == 403
    assert client.delete(f"/api/v1/uploads/{others['id']}", headers=headers(treasurer_token)).status_code == 403
    # another festival's file is invisible
    assert client.delete(f"/api/v1/uploads/{elsewhere['id']}", headers=headers("member-token")).status_code == 404
    # own file, and an admin deleting someone else's
    assert client.delete(f"/api/v1/uploads/{mine['id']}", headers=headers("member-token")).status_code == 204
    assert client.delete(f"/api/v1/uploads/{others['id']}", headers=headers()).status_code == 204
    left = [r["id"] for r in fake_db.tables["file_attachments"]]
    assert left == [elsewhere["id"]]
    assert deleted_keys == ["cld:image:a:jpg", "cld:image:b:jpg"]
    assert client.delete(f"/api/v1/uploads/{mine['id']}", headers=headers()).status_code == 404


def test_cloudinary_destroy_request(monkeypatch):
    import asyncio
    from urllib.parse import parse_qs

    import httpx

    from app.core.config import Settings

    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["form"] = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        return httpx.Response(200, json={"result": "not found"})

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    asyncio.run(storage_service.delete_file(Settings(cloudinary_url="cloudinary://123:s3cret@demo"), "cld:raw:vf/f/bill-x.pdf:pdf"))
    assert seen["path"] == "/v1_1/demo/raw/destroy"
    form = seen["form"]
    assert form["public_id"] == "vf/f/bill-x.pdf" and form["type"] == "private" and form["api_key"] == "123"
    params = {k: v for k, v in form.items() if k not in ("api_key", "signature")}
    assert form["signature"] == storage_service.sign(params, "s3cret")
