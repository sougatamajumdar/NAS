import json
import os
import tempfile
from unittest.mock import MagicMock, patch
from django.test import TestCase, Client, override_settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from bson import ObjectId
from storage.models import Node, StorageDisk, UserQuota, PublicShare, BackupRecord, UploadSession, UserStorageMapping
from storage.services import (
    get_user_quota_info,
    check_user_quota,
    soft_delete_node_recursive,
    restore_node_recursive,
    empty_user_trash,
    resolve_unique_filename,
    cleanup_old_uploads,
    cleanup_expired_trash,
)
from storage.ai_services import (
    tokenize,
    cosine_similarity,
    local_extractive_summarize,
    chat_with_files,
    find_storage_duplicates,
    auto_generate_tags_and_categorize,
    is_clean_readable_text,
    extract_pdf_text,
    summarize_file_node,
    run_ocr_with_metadata,
)

User = get_user_model()


class AuthAndUserTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="StrongPassword123!"
        )
        self.admin = User.objects.create_user(
            username="adminuser",
            email="admin@example.com",
            password="AdminPassword123!",
            is_staff=True,
            is_superuser=True
        )

    def test_csrf_endpoint(self):
        response = self.client.get("/api/auth/csrf/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("csrfToken", response.json())

    def test_login_success(self):
        response = self.client.post(
            "/api/auth/login/",
            data=json.dumps({
                "username": "testuser",
                "password": "StrongPassword123!"
            }),
            content_type="application/json"
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["user"]["username"], "testuser")
        self.assertIn("message", data)

    def test_login_invalid_credentials(self):
        response = self.client.post(
            "/api/auth/login/",
            data=json.dumps({
                "username": "testuser",
                "password": "WrongPassword!"
            }),
            content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)

    def test_me_and_logout(self):
        self.client.force_login(self.user)
        me_res = self.client.get("/api/auth/me/")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["username"], "testuser")

        logout_res = self.client.post("/api/auth/logout/")
        self.assertEqual(logout_res.status_code, 200)

    def test_change_password(self):
        self.client.force_login(self.user)
        res = self.client.post(
            "/api/auth/change-password/",
            data=json.dumps({
                "old_password": "StrongPassword123!",
                "new_password": "NewStrongPassword456@"
            }),
            content_type="application/json"
        )
        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewStrongPassword456@"))

    def test_change_password_invalid_old(self):
        self.client.force_login(self.user)
        res = self.client.post(
            "/api/auth/change-password/",
            data=json.dumps({
                "old_password": "IncorrectPassword",
                "new_password": "NewStrongPassword456@"
            }),
            content_type="application/json"
        )
        self.assertEqual(res.status_code, 400)

    def test_user_profile(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/auth/profile/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["username"], "testuser")
        self.assertIn("quota", data)


class QuotaAndStorageTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="quotauser",
            email="quota@example.com",
            password="Password123!"
        )

    def test_quota_service_and_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/user/quota/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["user_id"], self.user.id)
        self.assertGreater(data["max_bytes"], 0)
        self.assertEqual(data["used_bytes"], 0)
        self.assertFalse(data["is_exceeded"])

    def test_quota_check_exceeded(self):
        # 100 TB request should exceed standard quota
        with self.assertRaises(ValueError):
            check_user_quota(self.user.id, 100 * 1024 * 1024 * 1024 * 1024)


class AIServicesTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="aiuser",
            email="ai@example.com",
            password="AIPassword123!"
        )

    def test_nlp_tokenization(self):
        text = "The quarterly financial report for Q3 in NAS Storage."
        tokens = tokenize(text)
        self.assertIn("quarterly", tokens)
        self.assertIn("financial", tokens)
        self.assertIn("report", tokens)
        self.assertNotIn("the", tokens)
        self.assertNotIn("for", tokens)

    def test_cosine_similarity(self):
        from collections import Counter
        v1 = Counter(["nas", "storage", "cloud"])
        v2 = Counter(["nas", "cloud", "backup"])
        score = cosine_similarity(v1, v2)
        self.assertGreater(score, 0.5)

    def test_extractive_summarization(self):
        long_text = (
            "Network-attached storage (NAS) is a dedicated file-level storage server. "
            "It connects directly to a computer network and provides data access to a heterogeneous group of clients. "
            "NAS devices are optimized for serving files by either their hardware, software, or configuration. "
            "They are frequently manufactured as a computer appliance: a purpose-built specialized computer. "
            "NAS systems are networked appliances that contain one or more storage drives, often arranged into logical, redundant storage containers or RAID."
        )
        summary = local_extractive_summarize(long_text, num_sentences=2)
        self.assertTrue(len(summary) > 0)
        self.assertTrue(len(summary) < len(long_text))

    def test_chat_with_files_fallback(self):
        # Test fallback Q&A logic
        res = chat_with_files([], "What is the status?")
        self.assertIn("No readable document", res["answer"])

    def test_ai_chat_endpoint_with_message_key(self):
        self.client.force_login(self.user)
        res = self.client.post("/api/ai/chat/", {"message": "Hello NAS assistant"}, content_type="application/json")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("answer", data)

    def test_ai_search_endpoint_with_query_key(self):
        self.client.force_login(self.user)
        res = self.client.post("/api/ai/search/", {"query": "storage documentation"}, content_type="application/json")
        self.assertEqual(res.status_code, 200)

    def test_ai_summarize_missing_target_validation(self):
        self.client.force_login(self.user)
        # Calling without node_id or file_id in body should return 400, NOT 404!
        res = self.client.post("/api/ai/summarize/", {}, content_type="application/json")
        self.assertEqual(res.status_code, 400)

    def test_ai_status_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/ai/status/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("active_engine", data)
        self.assertIn("capabilities", data)

    def test_pdf_gibberish_rejection_and_clean_extraction(self):
        # Raw PDF syntax must be rejected by the readability guard
        raw_pdf_gibberish = "%PDF-1.4\n1 0 obj\n<< /Type /StructElem /S /P >>\nendobj\n"
        self.assertFalse(is_clean_readable_text(raw_pdf_gibberish))
        self.assertTrue(
            is_clean_readable_text(
                "Quarterly infrastructure budget review covers drive capacity planning and RAID expansion."
            )
        )

        # Synthetic unreadable PDF containing only structural dictionary markers
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tf_bad:
            tf_bad.write(b"%PDF-1.7\n1 0 obj\n<< /Type /StructElem /K [2 0 R] >>\nendobj\n")
            bad_pdf_path = tf_bad.name

        # Synthetic PDF containing real Tj/TJ text operators inside a stream
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tf_good:
            tf_good.write(
                b"%PDF-1.4\n1 0 obj\n<< /Length 92 >>\nstream\nBT\n/F1 12 Tf\n72 720 Td\n"
                b"(Network storage audit report highlights healthy drives and daily backups.) Tj\n"
                b"ET\nendstream\nendobj\n"
            )
            good_pdf_path = tf_good.name

        try:
            bad_node = Node(
                name="corrupt_struct.pdf",
                type="FILE",
                owner_id=self.user.id,
                file_path=bad_pdf_path,
                size=os.path.getsize(bad_pdf_path),
            )
            bad_node.save = lambda *a, **kw: None
            bad_res = summarize_file_node(bad_node)
            self.assertIn("error", bad_res)
            self.assertNotIn("/StructElem", bad_res.get("summary") or "")

            extracted = extract_pdf_text(good_pdf_path)
            self.assertIsNotNone(extracted)
            self.assertIn("Network storage audit report", extracted)

            good_node = Node(
                name="audit_report.pdf",
                type="FILE",
                owner_id=self.user.id,
                file_path=good_pdf_path,
                size=os.path.getsize(good_pdf_path),
            )
            good_node.save = lambda *a, **kw: None
            good_res = summarize_file_node(good_node)
            self.assertNotIn("error", good_res)
            self.assertIn("Network storage audit report", good_res.get("summary", ""))
        finally:
            if os.path.exists(bad_pdf_path):
                os.remove(bad_pdf_path)
            if os.path.exists(good_pdf_path):
                os.remove(good_pdf_path)

    def test_run_ocr_with_metadata_validation(self):
        # Unsupported binary extension should fail cleanly with diagnostic metadata
        with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as tf_bin:
            tf_bin.write(b"\x00\x01\x02\x03")
            bin_path = tf_bin.name

        try:
            bin_node = Node(
                name="blob.bin",
                type="FILE",
                owner_id=self.user.id,
                file_path=bin_path,
                size=4,
            )
            bin_node.save = lambda *a, **kw: None
            res = run_ocr_with_metadata(bin_node)
            self.assertIn("ocr_text", res)
            self.assertIn("detected", res)
            self.assertIn("engine", res)
            self.assertIn("message", res)
            self.assertFalse(res["detected"])
        finally:
            if os.path.exists(bin_path):
                os.remove(bin_path)


class BatchAndFileAPITests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="fileuser",
            email="fileuser@example.com",
            password="Password123!"
        )

    def test_batch_download_empty_validation(self):
        self.client.force_login(self.user)
        res = self.client.post(
            "/api/nodes/batch-download/",
            data=json.dumps({"node_ids": []}),
            content_type="application/json"
        )
        self.assertEqual(res.status_code, 400)

    def test_empty_trash_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.delete("/api/trash/")
        self.assertEqual(res.status_code, 200)
        self.assertIn("deleted_count", res.json())

    def test_tags_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/tags/")
        self.assertEqual(res.status_code, 200)
        self.assertIn("tags", res.json())


class AdminSecurityTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="normaluser",
            email="norm@example.com",
            password="Password123!"
        )
        self.admin = User.objects.create_user(
            username="superuser",
            email="super@example.com",
            password="SuperPassword123!",
            is_staff=True
        )

    def test_scan_disks_forbidden_for_normal_user(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/admin/disks/scan/")
        self.assertEqual(res.status_code, 403)

    def test_scan_disks_allowed_for_admin(self):
        self.client.force_login(self.admin)
        res = self.client.get("/api/admin/disks/scan/")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

    def test_admin_dashboard_stats(self):
        self.client.force_login(self.admin)
        res = self.client.get("/api/admin/dashboard/stats/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("users", data)
        self.assertIn("files", data)
        self.assertIn("folders", data)

    def test_disks_health_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/disks/health/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("disks", data)
        self.assertIsInstance(data["disks"], list)

    def test_admin_users_pagination_clamping_and_metadata(self):
        self.client.force_login(self.admin)
        # Requesting an out-of-range page should clamp cleanly instead of 404
        res = self.client.get("/api/admin/users/?page=99&page_size=1")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("count", data)
        self.assertIn("total_pages", data)
        self.assertIn("current_page", data)
        self.assertIn("page_size", data)
        self.assertEqual(data["page_size"], 1)
        self.assertLessEqual(data["current_page"], data["total_pages"])

    def test_nodes_tags_alias_and_empty_search_pagination(self):
        self.client.force_login(self.user)
        res_tags = self.client.get("/api/nodes/tags/")
        self.assertEqual(res_tags.status_code, 200)
        self.assertIn("tags", res_tags.json())

        res_search = self.client.get("/api/search/")
        self.assertEqual(res_search.status_code, 200)
        search_data = res_search.json()
        self.assertIn("results", search_data)
        self.assertEqual(search_data["count"], 0)

    def test_storage_stats_safe_endpoint(self):
        self.client.force_login(self.user)
        res = self.client.get("/api/storage/stats/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("total_storage", data)
        self.assertIn("quota", data)

    def test_admin_settings_and_ollama_endpoints(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "test_nas_settings.json")
            with override_settings(NAS_SETTINGS_FILE=settings_file):
                # Normal user must receive 403
                self.client.force_login(self.user)
                self.assertEqual(self.client.get("/api/admin/settings/").status_code, 403)
                self.assertEqual(self.client.get("/api/admin/ai/ollama/status/").status_code, 403)

                # Admin can read and update AI engine + NAS settings
                self.client.force_login(self.admin)
                get_res = self.client.get("/api/admin/settings/")
                self.assertEqual(get_res.status_code, 200)
                payload = get_res.json().get("data", get_res.json())
                self.assertIn("settings", payload)
                self.assertIn("recommended_models", payload)
                self.assertIn("host_platform", payload)

                patch_res = self.client.patch(
                    "/api/admin/settings/",
                    data=json.dumps({
                        "ai_engine": "ollama",
                        "ollama_base_url": "http://127.0.0.1:11434/",
                        "ollama_model": "qwen2.5:1.5b",
                        "ollama_vision_model": "moondream",
                        "default_quota_gb": 100,
                        "allow_public_shares": False,
                    }),
                    content_type="application/json",
                )
                self.assertEqual(patch_res.status_code, 200)
                updated = patch_res.json().get("data", patch_res.json())["settings"]
                self.assertEqual(updated["ollama_model"], "qwen2.5:1.5b")
                self.assertEqual(updated["ollama_base_url"], "http://127.0.0.1:11434")
                self.assertEqual(updated["default_quota_gb"], 100)
                self.assertFalse(updated["allow_public_shares"])

                # Policy enforcement on public shares
                share_res = self.client.post(
                    "/api/public/shares/",
                    data=json.dumps({"node_id": "abc"}),
                    content_type="application/json",
                )
                self.assertEqual(share_res.status_code, 403)

    def test_ollama_inference_and_graceful_fallback(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "test_nas_settings.json")
            note_file = os.path.join(tmp_dir, "architecture.txt")
            with open(note_file, "w", encoding="utf-8") as f:
                f.write(
                    "CloudNAS runs natively across Linux, Windows, and macOS hosts. "
                    "Small Ollama models provide unlimited local RAG Q&A and summarization without external API keys."
                )

            with override_settings(NAS_SETTINGS_FILE=settings_file):
                self.client.force_login(self.admin)
                self.client.patch(
                    "/api/admin/settings/",
                    data=json.dumps({
                        "ai_engine": "ollama",
                        "ollama_model": "qwen2.5:1.5b",
                        "ai_auto_fallback": True,
                    }),
                    content_type="application/json",
                )

                node = Node(
                    name="architecture.txt",
                    type="FILE",
                    owner_id=self.admin.id,
                    file_path=note_file,
                    size=os.path.getsize(note_file),
                )
                node.save = lambda *a, **kw: None

                mock_resp = MagicMock()
                mock_resp.status_code = 200
                mock_resp.json.return_value = {
                    "message": {"content": "**Overview**: CloudNAS uses local Ollama models cross-platform."}
                }

                with patch("storage.ai_services.requests.post", return_value=mock_resp):
                    sum_res = summarize_file_node(node)
                    self.assertEqual(sum_res["source"], "ollama (qwen2.5:1.5b)")
                    self.assertIn("CloudNAS", sum_res["summary"])

                    chat_res = chat_with_files([node], "Which OS hosts are supported?")
                    self.assertEqual(chat_res["model"], "ollama:qwen2.5:1.5b")
                    self.assertIn("architecture.txt", chat_res["citations"])

                # Simulate Ollama daemon offline -> automatic local_nlp fallback
                with patch("storage.ai_services.requests.post", side_effect=OSError("Connection refused")):
                    fb_sum = summarize_file_node(node)
                    self.assertEqual(fb_sum["source"], "local_nlp")
                    self.assertIn("CloudNAS", fb_sum["summary"])

                    fb_chat = chat_with_files([node], "What does Ollama provide?")
                    self.assertEqual(fb_chat["model"], "local_nlp")

    def test_pdf_tounicode_cmap_kerning_and_control_char_fixes(self):
        # Bug 1 & 2: CMap stream + /ToUnicode decoding without leaking "Adobe UCS"
        cmap_stream = (
            b"/CIDInit /ProcSet findresource begin\n"
            b"begincmap\n/CMapName /Adobe-Identity-UCS def\n"
            b"3 beginbfchar\n<0003> <0020>\n<0036> <0053>\n<0052> <006F>\nendbfchar\n"
            b"1 beginbfrange\n<0044> <0045> <0061>\nendbfrange\n"
            b"endcmap\n"
        )
        # Bug 3: TJ kerning keeps letters joined cleanly inside words
        pdf_bytes = (
            b"%PDF-1.5\n"
            b"1 0 obj\n<< /Type /Page /Resources << /Font << /F4 2 0 R >> >> /Contents 4 0 R >>\nendobj\n"
            b"2 0 obj\n<< /Type /Font /Subtype /Type0 /ToUnicode 3 0 R >>\nendobj\n"
            b"3 0 obj\n<< /Length " + str(len(cmap_stream)).encode() + b" >>\nstream\n"
            + cmap_stream +
            b"\nendstream\nendobj\n"
            b"4 0 obj\n<< /Length 120 >>\nstream\n"
            b"BT\n/F4 14 Tf\n<0036005200440003> Tj\n[(T)-9(A)-4(B)-4(L)4(E)-4( )-9(OF)-7( )7(C)8(ONT)8(E)4(NTS)] TJ\nET\n"
            b"\nendstream\nendobj\n"
        )
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tf:
            tf.write(pdf_bytes)
            pdf_path = tf.name

        try:
            extracted = extract_pdf_text(pdf_path)
            self.assertIsNotNone(extracted)
            self.assertIn("Soa", extracted)
            self.assertIn("TABLE OF CONTENTS", extracted)
            self.assertNotIn("Adobe UCS", extracted)
            self.assertNotIn("\x03", extracted)
        finally:
            if os.path.exists(pdf_path):
                os.remove(pdf_path)

        # Bug 4: C0 control chars & CID noise must fail is_clean_readable_text
        self.assertFalse(is_clean_readable_text("6 R X J D W D \x03 0 D M X P G D U \x1d VRXJDWD"))
        self.assertFalse(is_clean_readable_text("Adobe UCS \xff\xff , : F K P S W z"))

    def test_ollama_hallucination_guard_and_vision_validation(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "test_settings.json")
            invoice_file = os.path.join(tmp_dir, "invoice_april.txt")
            with open(invoice_file, "w", encoding="utf-8") as f:
                f.write(
                    "April Cloud Hosting Invoice #4082. Total amount due is 245.00 USD before May 15. "
                    "Billed to Acme Logistics for compute cluster maintenance."
                )

            img_path = os.path.join(tmp_dir, "scan.png")
            Image.new("RGBA", (64, 64), (255, 255, 255, 255)).save(img_path)

            with override_settings(NAS_SETTINGS_FILE=settings_file):
                self.client.force_login(self.admin)
                # Bug 5: Reject off-topic NAS-app hallucination and keep document-grounded summary
                self.client.patch(
                    "/api/admin/settings/",
                    data=json.dumps({
                        "ai_engine": "ollama",
                        "ollama_model": "qwen2.5:1.5b",
                        "ollama_vision_model": "qwen2.5-coder:1.5b",  # invalid non-vision model!
                        "ai_auto_fallback": True,
                    }),
                    content_type="application/json",
                )

                inv_node = Node(
                    name="invoice_april.txt",
                    type="FILE",
                    owner_id=self.admin.id,
                    file_path=invoice_file,
                    size=os.path.getsize(invoice_file),
                )
                inv_node.save = lambda *a, **kw: None

                hallucinated_resp = MagicMock()
                hallucinated_resp.status_code = 200
                hallucinated_resp.json.return_value = {
                    "message": {"content": "**Overview**: This is a local NAS AI assistant application designed to manage your CloudNAS platform."}
                }

                with patch("storage.ai_services.requests.post", return_value=hallucinated_resp):
                    res = summarize_file_node(inv_node)
                    self.assertEqual(res["source"], "local_nlp")
                    self.assertIn("Invoice #4082", res["summary"])
                    self.assertNotIn("NAS AI assistant", res["summary"])

                # Bug 6 & poisoned cache clear: non-vision model must NOT run image OCR; stale gibberish is cleared
                img_node = Node(
                    name="scan.png",
                    type="FILE",
                    owner_id=self.admin.id,
                    file_path=img_path,
                    size=os.path.getsize(img_path),
                    ocr_text="Adobe UCS \x03 6 R X J D W D",
                )
                img_node.save = lambda *a, **kw: None
                ocr_res = run_ocr_with_metadata(img_node)
                self.assertFalse(ocr_res["detected"])
                self.assertIsNone(img_node.ocr_text)


class PriorityAddonsAndPolicyTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="addonuser",
            email="addon@example.com",
            password="StrongPassword123!",
        )
        self.admin = User.objects.create_user(
            username="addonadmin",
            email="addonadmin@example.com",
            password="AdminPassword123!",
            is_staff=True,
            is_superuser=True,
        )

    def test_public_system_config_and_upload_limit_enforcement(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "nas_settings.json")
            with override_settings(NAS_SETTINGS_FILE=settings_file):
                self.client.force_login(self.admin)
                self.client.patch(
                    "/api/admin/settings/",
                    data=json.dumps({
                        "system_name": "HomeVault",
                        "max_upload_size_mb": 10,
                        "trash_retention_days": 14,
                        "allow_public_shares": False,
                    }),
                    content_type="application/json",
                )
                self.client.logout()

                cfg_res = self.client.get("/api/system/public-config/")
                self.assertEqual(cfg_res.status_code, 200)
                cfg = cfg_res.json()
                self.assertEqual(cfg["system_name"], "HomeVault")
                self.assertEqual(cfg["max_upload_size_mb"], 10)
                self.assertEqual(cfg["trash_retention_days"], 14)
                self.assertFalse(cfg["allow_public_shares"])

                # Upload limit enforced at /api/upload/initiate/
                self.client.force_login(self.user)
                oversize_res = self.client.post(
                    "/api/upload/initiate/",
                    data=json.dumps({
                        "filename": "big.bin",
                        "total_size": 15 * 1024 * 1024,
                        "total_chunks": 3,
                        "chunk_size": 5 * 1024 * 1024,
                        "file_hash": "a" * 64,
                    }),
                    content_type="application/json",
                )
                self.assertEqual(oversize_res.status_code, 400)
                self.assertIn("10 MB", oversize_res.json()["error"])

    def test_resolve_unique_filename_and_initiate_conflict_modes(self):
        # 1. Unit check resolve_unique_filename increment logic
        def fake_filter(**kwargs):
            name = kwargs.get("name__iexact")
            qs = MagicMock()
            qs.first.return_value = object() if name in ("report.txt", "report (1).txt") else None
            return qs

        mock_node_mgr = MagicMock()
        mock_node_mgr.filter.side_effect = fake_filter
        with patch.object(Node, "objects", mock_node_mgr):
            self.assertEqual(resolve_unique_filename(1, None, "report.txt"), "report (2).txt")

        # 2. InitiateUploadView fail vs keep_both
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "nas_settings.json")
            disk = StorageDisk(name="TestPool", mount_path=tmp_dir, is_active=True)
            existing_node = Node(name="doc.txt", type="FILE", owner_id=self.user.id)

            mock_node_qs = MagicMock()
            mock_node_qs.first.return_value = existing_node
            mock_node_mgr2 = MagicMock()
            mock_node_mgr2.filter.return_value = mock_node_qs

            with override_settings(NAS_SETTINGS_FILE=settings_file):
                self.client.force_login(self.user)
                with patch("storage.views.check_user_quota", return_value=None), \
                     patch("storage.views.get_available_disk", return_value=disk), \
                     patch.object(Node, "objects", mock_node_mgr2):
                    fail_res = self.client.post(
                        "/api/upload/initiate/",
                        data=json.dumps({
                            "filename": "doc.txt",
                            "total_size": 100,
                            "total_chunks": 1,
                            "chunk_size": 100,
                            "file_hash": "b" * 64,
                            "conflict_mode": "fail",
                        }),
                        content_type="application/json",
                    )
                    self.assertEqual(fail_res.status_code, 400)
                    self.assertEqual(fail_res.json()["code"], "FILE_EXISTS")

                    with patch("storage.views.resolve_unique_filename", return_value="doc (1).txt"), \
                         patch("storage.views.UploadSession.save", return_value=None):
                        keep_res = self.client.post(
                            "/api/upload/initiate/",
                            data=json.dumps({
                                "filename": "doc.txt",
                                "total_size": 100,
                                "total_chunks": 1,
                                "chunk_size": 100,
                                "file_hash": "b" * 64,
                                "conflict_mode": "keep_both",
                            }),
                            content_type="application/json",
                        )
                        self.assertEqual(keep_res.status_code, 200)
                        self.assertEqual(keep_res.json()["filename"], "doc (1).txt")

    def test_cleanup_services_and_admin_maintenance_view(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            stale_dir = os.path.join(tmp_dir, "stale_session")
            os.makedirs(stale_dir, exist_ok=True)
            part_file = os.path.join(stale_dir, "0.part")
            with open(part_file, "wb") as f:
                f.write(b"1234567890")

            mock_session = MagicMock()
            mock_session.temp_path = stale_dir
            mock_sess_mgr = MagicMock()
            mock_sess_mgr.filter.return_value = [mock_session]
            with patch.object(UploadSession, "objects", mock_sess_mgr):
                res = cleanup_old_uploads(hours=24)
                self.assertEqual(res["cleaned_sessions"], 1)
                self.assertEqual(res["freed_bytes"], 10)
                self.assertFalse(os.path.exists(stale_dir))
                mock_session.delete.assert_called_once()

            expired_node = MagicMock(type="FILE", size=2048)
            mock_node_mgr = MagicMock()
            mock_node_mgr.filter.return_value = [expired_node]
            with patch.object(Node, "objects", mock_node_mgr), \
                 patch("storage.services.delete_node_recursive") as mock_del:
                trash_res = cleanup_expired_trash(days=30)
                self.assertEqual(trash_res["deleted_count"], 1)
                self.assertEqual(trash_res["reclaimed_bytes"], 2048)
                mock_del.assert_called_once_with(expired_node)

        self.client.force_login(self.user)
        forbidden = self.client.post("/api/admin/maintenance/", data=json.dumps({"action": "all"}), content_type="application/json")
        self.assertEqual(forbidden.status_code, 403)

        self.client.force_login(self.admin)
        with patch("storage.views.cleanup_old_uploads", return_value={"cleaned_sessions": 2, "freed_bytes": 512}), \
             patch("storage.views.cleanup_expired_trash", return_value={"deleted_count": 1, "reclaimed_bytes": 1024, "retention_days": 30}):
            ok = self.client.post(
                "/api/admin/maintenance/",
                data=json.dumps({"action": "all"}),
                content_type="application/json",
            )
            self.assertEqual(ok.status_code, 200)
            payload = ok.json()
            self.assertEqual(payload["uploads"]["cleaned_sessions"], 2)
            self.assertEqual(payload["trash"]["deleted_count"], 1)

    def test_folder_download_zip(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            sample_path = os.path.join(tmp_dir, "hello.txt")
            with open(sample_path, "w", encoding="utf-8") as f:
                f.write("Hello folder ZIP")

            folder_oid = ObjectId()
            child_oid = ObjectId()
            folder_node = Node(id=folder_oid, name="Projects", type="FOLDER", owner_id=self.user.id)
            child_file = Node(id=child_oid, name="hello.txt", type="FILE", owner_id=self.user.id, file_path=sample_path)

            def node_filter_side_effect(**kwargs):
                if kwargs.get("parent") == folder_node:
                    return [child_file]
                return []

            mock_node_mgr = MagicMock()
            mock_node_mgr.filter.side_effect = node_filter_side_effect

            self.client.force_login(self.user)
            with patch("storage.views.BaseAPIView.get_node", return_value=folder_node), \
                 patch.object(Node, "objects", mock_node_mgr):
                res = self.client.get(f"/api/download/folder/{folder_oid}/")
                self.assertEqual(res.status_code, 200)
                self.assertIn("Projects.zip", res["Content-Disposition"])
                body = b"".join(res.streaming_content)
                self.assertTrue(body.startswith(b"PK"))

    def test_public_share_preview_and_password_gate(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            txt_path = os.path.join(tmp_dir, "notes.txt")
            with open(txt_path, "w", encoding="utf-8") as f:
                f.write("Shared inline preview text")

            node = Node(id=ObjectId(), name="notes.txt", type="FILE", owner_id=self.user.id, file_path=txt_path, is_trashed=False)
            share = MagicMock(
                share_token="tok-preview",
                allow_download=False,
                is_active=True,
                expires_at=None,
                password_hash=make_password("secret99"),
                node=node,
            )

            mock_qs = MagicMock()
            mock_qs.first.return_value = share
            mock_share_mgr = MagicMock()
            mock_share_mgr.filter.return_value = mock_qs

            with patch.object(PublicShare, "objects", mock_share_mgr):
                unauth = self.client.post(
                    "/api/public/share/tok-preview/preview/",
                    data=json.dumps({"password": "wrong"}),
                    content_type="application/json",
                )
                self.assertEqual(unauth.status_code, 401)

                ok = self.client.post(
                    "/api/public/share/tok-preview/preview/",
                    data=json.dumps({"password": "secret99"}),
                    content_type="application/json",
                )
                self.assertEqual(ok.status_code, 200)
                self.assertEqual(b"".join(ok.streaming_content), b"Shared inline preview text")

    def test_backup_detail_download_and_delete(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            zip_path = os.path.join(tmp_dir, "backup_1.zip")
            with open(zip_path, "wb") as f:
                f.write(b"PK\x03\x04mockzip")

            backup = MagicMock(id="b1", backup_file=zip_path)
            mock_br_mgr = MagicMock()
            mock_br_mgr.get.return_value = backup
            self.client.force_login(self.admin)

            with patch.object(BackupRecord, "objects", mock_br_mgr):
                dl = self.client.get("/api/admin/backups/b1/download/")
                self.assertEqual(dl.status_code, 200)
                self.assertEqual(b"".join(dl.streaming_content), b"PK\x03\x04mockzip")

                rm = self.client.delete("/api/admin/backups/b1/")
                self.assertEqual(rm.status_code, 200)
                self.assertFalse(os.path.exists(zip_path))
                backup.delete.assert_called_once()

    def test_ai_streaming_endpoints(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            settings_file = os.path.join(tmp_dir, "nas_settings.json")
            note_path = os.path.join(tmp_dir, "brief.txt")
            with open(note_path, "w", encoding="utf-8") as f:
                f.write("Kubernetes deployment plan uses rolling updates and liveness probes.")

            node_oid = ObjectId()
            node = Node(id=node_oid, name="brief.txt", type="FILE", owner_id=self.user.id, file_path=note_path)
            node.save = lambda *a, **kw: None

            with override_settings(NAS_SETTINGS_FILE=settings_file):
                self.client.force_login(self.admin)
                self.client.patch(
                    "/api/admin/settings/",
                    data=json.dumps({"ai_engine": "local_nlp"}),
                    content_type="application/json",
                )
                self.client.force_login(self.user)

                with patch("storage.views.BaseAPIView.get_node", return_value=node):
                    chat_res = self.client.post(
                        "/api/ai/chat/stream/",
                        data=json.dumps({"question": "What deployment strategy?", "node_ids": [str(node_oid)]}),
                        content_type="application/json",
                    )
                    self.assertEqual(chat_res.status_code, 200)
                    self.assertIn("text/event-stream", chat_res["Content-Type"])
                    chat_body = b"".join(chat_res.streaming_content).decode("utf-8")
                    self.assertIn('"type": "done"', chat_body)

                    sum_res = self.client.post(f"/api/ai/summarize/{node_oid}/stream/")
                    self.assertEqual(sum_res.status_code, 200)
                    sum_body = b"".join(sum_res.streaming_content).decode("utf-8")
                    self.assertIn('"type": "done"', sum_body)
                    self.assertIn("rolling updates", sum_body)

    def test_preview_and_download_resilience(self):
        from pymongo.errors import ServerSelectionTimeoutError

        node_oid = ObjectId()
        # 1. Missing file_path -> clean 404 JSON (never 500 TypeError)
        missing_node = Node(id=node_oid, name="empty.txt", type="FILE", owner_id=self.user.id, file_path=None)
        self.client.force_login(self.user)
        with patch("storage.views.BaseAPIView.get_node", return_value=missing_node):
            p_res = self.client.get(f"/api/preview/{node_oid}/")
            d_res = self.client.get(f"/api/download/{node_oid}/")
            self.assertEqual(p_res.status_code, 404)
            self.assertEqual(d_res.status_code, 404)

        # 2. Primary election fallback: retry SECONDARY_PREFERRED succeeds cleanly
        with tempfile.TemporaryDirectory() as tmp_dir:
            file_path = os.path.join(tmp_dir, "sample.txt")
            with open(file_path, "w", encoding="utf-8") as f:
                f.write("Preview works cleanly via replica fallback!")
            ok_node = Node(id=node_oid, name="sample.txt", type="FILE", owner_id=self.user.id, file_path=file_path)

            primary_qs = MagicMock()
            primary_qs.get.side_effect = ServerSelectionTimeoutError("ReplicaSetNoPrimary")
            secondary_qs = MagicMock()
            secondary_qs.get.return_value = ok_node
            mock_node_mgr = MagicMock()
            mock_node_mgr.read_preference.side_effect = [primary_qs, secondary_qs]

            with patch.object(Node, "objects", mock_node_mgr):
                res = self.client.get(f"/api/preview/{node_oid}/")
                self.assertEqual(res.status_code, 200)
                self.assertEqual(b"".join(res.streaming_content), b"Preview works cleanly via replica fallback!")

        # 3. Invalid ObjectId returns 404 instead of 500
        real_bad = self.client.get("/api/preview/not-an-object-id/")
        self.assertEqual(real_bad.status_code, 404)


class AdminUserStorageMappingTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="mapuser",
            email="mapuser@example.com",
            password="StrongPassword123!",
        )
        self.user2 = User.objects.create_user(
            username="mapuser2",
            email="mapuser2@example.com",
            password="StrongPassword123!",
        )
        self.admin = User.objects.create_user(
            username="mapadmin",
            email="mapadmin@example.com",
            password="AdminPassword123!",
            is_staff=True,
            is_superuser=True,
        )

    def test_admin_only_permissions_on_storage_mapping_endpoints(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/api/admin/storage-mappings/").status_code, 403)
        self.assertEqual(self.client.post("/api/admin/storage-mappings/", {}).status_code, 403)
        res = self.client.post(
            "/api/admin/storage-mappings/manipulate/",
            data=json.dumps({"action": "recalculate_usage"}),
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

    def test_scan_inspect_and_sync_direct_hdd_files_to_user_db(self):
        from storage.services import (
            scan_mapping_summary,
            inspect_directory_against_db,
            sync_mapping_to_user_db,
        )

        with tempfile.TemporaryDirectory() as tmp_dir:
            user_dir = os.path.join(tmp_dir, "users", f"user_{self.user.id}", "storage_1")
            sub_dir = os.path.join(user_dir, "Movies", "2026")
            os.makedirs(sub_dir, exist_ok=True)
            direct_file = os.path.join(sub_dir, "trailer.txt")
            with open(direct_file, "w", encoding="utf-8") as f:
                f.write("Direct HDD file copied via external drive")

            disk_oid = ObjectId()
            disk = StorageDisk(id=disk_oid, name="ExternalHDD", mount_path=tmp_dir, total_space=1000000, is_active=True)
            mapping_oid = ObjectId()
            mapping = UserStorageMapping(
                id=mapping_oid,
                user_id=self.user.id,
                disk=disk,
                storage_path=user_dir,
                is_primary=True,
            )

            # In-memory DB store simulation
            saved_nodes = []
            node_mgr = MagicMock()
            node_mgr.filter.side_effect = lambda **kw: _MockQuerySet(saved_nodes, kw)
            node_mgr.all.side_effect = lambda: list(saved_nodes)

            with patch.object(Node, "objects", node_mgr), \
                 patch.object(Node, "save", new=lambda self_n, *a, **kw: _mock_save_node(saved_nodes, self_n)), \
                 patch("storage.services.get_user_quota_info", return_value={"used_bytes": 41, "max_bytes": 1000}), \
                 patch("storage.services.refresh_disk_usage", return_value=None):
                summary = scan_mapping_summary(mapping)
                self.assertEqual(summary["disk_file_count"], 1)
                self.assertEqual(summary["db_file_count"], 0)
                self.assertEqual(summary["untracked_count"], 1)

                # Traversal blocked
                with self.assertRaises(ValueError):
                    inspect_directory_against_db(user_dir, subpath="../../etc")

                listing = inspect_directory_against_db(user_dir, subpath="Movies/2026", owner_map={self.user.id: "mapuser"})
                self.assertEqual(len(listing["entries"]), 1)
                self.assertEqual(listing["entries"][0]["status"], "untracked")

                sync_res = sync_mapping_to_user_db(mapping, auto_tag=False)
                self.assertEqual(sync_res["folders_created"], 2)  # Movies + 2026
                self.assertEqual(sync_res["files_indexed"], 1)

                # Idempotent re-sync should skip existing
                sync_res2 = sync_mapping_to_user_db(mapping, auto_tag=False)
                self.assertEqual(sync_res2["files_indexed"], 0)
                self.assertEqual(sync_res2["skipped_existing"], 1)

                # Summary now shows synced in DB, 0 untracked
                summary_after = scan_mapping_summary(mapping)
                self.assertEqual(summary_after["db_file_count"], 1)
                self.assertEqual(summary_after["untracked_count"], 0)
                self.assertTrue(summary_after["contains_files"])
                listing_after = inspect_directory_against_db(
                    user_dir,
                    subpath="Movies/2026",
                    owner_map={self.user.id: "mapuser"},
                    target_user_id=self.user.id,
                )
                self.assertEqual(listing_after["entries"][0]["status"], "synced")

                # Drop a new file + empty nested folder inside already-synced 'Movies' folder
                extra_file = os.path.join(sub_dir, "trailer2.txt")
                with open(extra_file, "w") as f:
                    f.write("second trailer on hdd")
                empty_sub = os.path.join(user_dir, "Movies", "Extras")
                os.makedirs(empty_sub, exist_ok=True)

                # Directory inspector on root shows 'Movies' contains untracked files inside
                root_listing = inspect_directory_against_db(
                    user_dir,
                    subpath="",
                    owner_map={self.user.id: "mapuser"},
                    target_user_id=self.user.id,
                )
                movies_entry = root_listing["entries"][0]
                self.assertTrue(movies_entry["contains_files"])
                self.assertEqual(movies_entry["child_file_count"], 2)
                self.assertEqual(movies_entry["child_synced_count"], 1)
                self.assertEqual(movies_entry["child_untracked_count"], 1)

                # Individual folder re-sync on 'Movies' indexes the new file + empty subfolder
                indiv_sync = sync_mapping_to_user_db(
                    mapping,
                    relative_paths=["Movies"],
                    auto_tag=False,
                    force_resync=True,
                )
                self.assertEqual(indiv_sync["files_indexed"], 1)
                self.assertEqual(indiv_sync["folders_created"], 1)  # Extras empty folder
                self.assertEqual(indiv_sync["files_updated"], 1)    # trailer1 refreshed via force_resync
                self.assertEqual(indiv_sync["total_scanned_files"], 2)

    def test_admin_user_database_overview_and_permissions(self):
        from storage.services import get_admin_user_database_overview

        # Non-admin must be denied
        self.client.force_login(self.user)
        resp_denied = self.client.get(f"/api/admin/user-database/{self.user.id}/")
        self.assertEqual(resp_denied.status_code, 403)

        with tempfile.TemporaryDirectory() as tmp_dir:
            file_path = os.path.join(tmp_dir, "notes.txt")
            with open(file_path, "w") as f:
                f.write("admin inspected text")

            disk = StorageDisk(id=ObjectId(), name="MainHDD", mount_path=tmp_dir, total_space=100000, is_active=True)
            folder = Node(id=ObjectId(), name="Work", type="FOLDER", owner_id=self.user.id, disk=disk, parent=None)
            active_file = Node(
                id=ObjectId(),
                name="notes.txt",
                type="FILE",
                owner_id=self.user.id,
                parent=folder,
                disk=disk,
                file_path=file_path,
                size=20,
                is_starred=True,
            )
            trashed_file = Node(
                id=ObjectId(),
                name="old.txt",
                type="FILE",
                owner_id=self.user.id,
                parent=None,
                disk=disk,
                file_path=os.path.join(tmp_dir, "missing_old.txt"),
                size=10,
                is_trashed=True,
            )
            saved_nodes = [folder, active_file, trashed_file]
            node_mgr = MagicMock()
            node_mgr.filter.side_effect = lambda **kw: _MockQuerySet(saved_nodes, kw)

            with patch.object(Node, "objects", node_mgr):
                tree_data = get_admin_user_database_overview(self.user.id, view_mode="tree", parent_id=str(folder.id))
                self.assertEqual(tree_data["stats"]["active_files"], 1)
                self.assertEqual(tree_data["stats"]["active_folders"], 1)
                self.assertEqual(tree_data["stats"]["trashed_files"], 1)
                self.assertEqual(tree_data["stats"]["starred_count"], 1)
                self.assertEqual(tree_data["stats"]["orphaned_files"], 1)
                self.assertEqual(len(tree_data["nodes"]), 1)
                self.assertEqual(tree_data["nodes"][0]["folder_path"], "/Work")
                self.assertEqual(tree_data["breadcrumbs"][0]["name"], "Work")

                trash_view = get_admin_user_database_overview(self.user.id, view_mode="all", filter_by="trash")
                self.assertEqual(len(trash_view["nodes"]), 1)
                self.assertEqual(trash_view["nodes"][0]["name"], "old.txt")

            # Admin API endpoint access works
            self.client.force_login(self.admin)
            with patch.object(Node, "objects", node_mgr), \
                 patch.object(Node, "save", new=lambda self_n, *a, **kw: _mock_save_node(saved_nodes, self_n)), \
                 patch.object(UserStorageMapping, "objects", MagicMock(filter=lambda **kw: [])), \
                 patch("storage.views.get_user_quota_info", return_value={"used_bytes": 20, "max_bytes": 1000}):
                resp_ok = self.client.get(f"/api/admin/user-database/{self.user.id}/?view_mode=all")
                self.assertEqual(resp_ok.status_code, 200)
                payload = resp_ok.json().get("data", resp_ok.json())
                self.assertEqual(payload["user"]["username"], "mapuser")
                self.assertEqual(payload["stats"]["active_files"], 1)

                # Stranded foreign/broken parent must STILL appear in Root Folder Tree and heal cleanly
                foreign_parent = Node(id=ObjectId(), name="OtherUserFolder", type="FOLDER", owner_id=self.user2.id)
                stranded = Node(
                    id=ObjectId(),
                    name="stranded.txt",
                    type="FILE",
                    owner_id=self.user.id,
                    parent=foreign_parent,
                    disk=disk,
                    file_path=file_path,
                    size=20,
                )
                saved_nodes.append(stranded)
                root_tree = get_admin_user_database_overview(self.user.id, view_mode="tree", parent_id=None)
                root_names = [n["name"] for n in root_tree["nodes"]]
                self.assertIn("stranded.txt", root_names)
                self.assertEqual(root_tree["stats"]["unlinked_parent_count"], 1)

                from storage.services import repair_user_broken_parents
                repaired = repair_user_broken_parents(self.user.id)
                self.assertEqual(repaired, 1)
                self.assertIsNone(stranded.parent)

    def test_assign_path_and_manipulate_safety_guards(self):
        from storage.services import assign_hdd_path_to_user, manipulate_mapping_data

        with tempfile.TemporaryDirectory() as tmp_dir:
            ext_folder = os.path.join(tmp_dir, "CameraRoll")
            os.makedirs(ext_folder, exist_ok=True)
            photo_path = os.path.join(ext_folder, "sunset.jpg")
            with open(photo_path, "wb") as f:
                f.write(b"\xff\xd8\xff\xe0MOCKJPEG")

            disk = StorageDisk(id=ObjectId(), name="MediaHDD", mount_path=tmp_dir, total_space=1000000, is_active=True)
            disk_mgr = MagicMock()
            disk_mgr.all.return_value = [disk]
            disk_mgr.filter.side_effect = lambda **kw: _MockQuerySet([disk], kw)

            saved_nodes = []
            node_mgr = MagicMock()
            node_mgr.filter.side_effect = lambda **kw: _MockQuerySet(saved_nodes, kw)
            node_mgr.all.side_effect = lambda: list(saved_nodes)

            saved_mappings = []
            map_mgr = MagicMock()
            map_mgr.filter.side_effect = lambda **kw: _MockQuerySet(saved_mappings, kw)
            map_mgr.all.return_value = saved_mappings

            with patch.object(StorageDisk, "objects", disk_mgr), \
                 patch.object(Node, "objects", node_mgr), \
                 patch.object(Node, "save", new=lambda self_n, *a, **kw: _mock_save_node(saved_nodes, self_n)), \
                 patch.object(UserStorageMapping, "objects", map_mgr), \
                 patch.object(UserStorageMapping, "save", new=lambda self_m, *a, **kw: _mock_save_node(saved_mappings, self_m)), \
                 patch("storage.services.get_user_quota_info", return_value={"used_bytes": 12, "max_bytes": 1000}), \
                 patch("storage.services.refresh_disk_usage", return_value=None):
                res = assign_hdd_path_to_user(
                    source_path=ext_folder,
                    target_user_id=self.user.id,
                    mode="link_in_place",
                    disk_id=str(disk.id),
                )
                self.assertEqual(res["files_indexed"], 1)
                self.assertEqual(len(saved_mappings), 1)
                self.assertEqual(saved_nodes[0].owner_id, self.user.id)

                # Reassign node ownership to user2 with physical relocation
                user2_vault = os.path.join(tmp_dir, "users", f"user_{self.user2.id}", "storage_1")
                reassigned = manipulate_mapping_data(
                    "reassign_owner",
                    node_id=str(saved_nodes[0].id),
                    target_user_id=self.user2.id,
                    move_physical=True,
                )
                self.assertEqual(reassigned["new_owner_id"], self.user2.id)
                self.assertEqual(saved_nodes[0].owner_id, self.user2.id)
                self.assertIsNone(saved_nodes[0].parent)
                self.assertFalse(saved_nodes[0].is_trashed)
                self.assertTrue(os.path.exists(reassigned["moved_physical_path"]))
                self.assertTrue(reassigned["moved_physical_path"].startswith(user2_vault))

                # Create folder + move reassigned item into it + rename
                created_f = manipulate_mapping_data(
                    "create_user_folder",
                    user_id=self.user2.id,
                    name="InboxFromAdmin",
                )
                self.assertTrue(created_f["created"])
                manipulate_mapping_data(
                    "move_node",
                    node_id=str(saved_nodes[0].id),
                    target_parent_id=created_f["folder_id"],
                )
                manipulate_mapping_data(
                    "rename_node",
                    node_id=str(saved_nodes[0].id),
                    new_name="renamed_sunset.jpg",
                )
                self.assertEqual(saved_nodes[0].name, "renamed_sunset.jpg")

                # Deleting root mount path must be blocked
                with self.assertRaises(ValueError):
                    manipulate_mapping_data("delete_untracked_path", path=tmp_dir)

                # Moving a web-uploaded UUID file from User2's vault to User2's SAME vault must NOT rename to '(1)' or create duplicate
                uuid_phys_path = os.path.join(user2_vault, "99aa11bb-uuid.pdf")
                with open(uuid_phys_path, "wb") as uf:
                    uf.write(b"%PDF-1.4\n%test")
                u2_mapping = UserStorageMapping(
                    id=ObjectId(),
                    user_id=self.user2.id,
                    disk=disk,
                    storage_path=user2_vault,
                    is_primary=True,
                )
                saved_mappings.append(u2_mapping)
                uuid_node = Node(
                    id=ObjectId(),
                    name="TaxReturn2026.pdf",
                    type="FILE",
                    owner_id=self.user2.id,
                    parent=None,
                    disk=disk,
                    file_path=uuid_phys_path,
                    size=14,
                )
                saved_nodes.append(uuid_node)

                same_move = assign_hdd_path_to_user(
                    source_path=uuid_phys_path,
                    target_user_id=self.user2.id,
                    mode="move_to_user_vault",
                    disk_id=str(disk.id),
                )
                self.assertTrue(same_move.get("in_place_updated"))
                self.assertEqual(uuid_node.name, "TaxReturn2026.pdf")
                self.assertTrue(os.path.exists(uuid_phys_path))
                self.assertFalse(os.path.exists(os.path.join(user2_vault, "99aa11bb-uuid (1).pdf")))

                # Moving that UUID file from User2's vault to User1's vault preserves DB name 'TaxReturn2026.pdf' with ZERO orphans!
                cross_move = assign_hdd_path_to_user(
                    source_path=uuid_phys_path,
                    target_user_id=self.user.id,
                    mode="move_to_user_vault",
                    disk_id=str(disk.id),
                )
                self.assertEqual(uuid_node.owner_id, self.user.id)
                self.assertEqual(uuid_node.name, "TaxReturn2026.pdf")
                self.assertIsNone(uuid_node.parent)
                self.assertFalse(os.path.exists(uuid_phys_path))
                self.assertTrue(os.path.exists(cross_move["moved_physical_path"]))
                self.assertEqual(uuid_node.file_path, cross_move["moved_physical_path"])


def _mock_save_node(store_list, obj):
    if not getattr(obj, "id", None):
        obj.id = ObjectId()
    if obj not in store_list:
        store_list.append(obj)
    return obj


class _MockQuerySet(list):
    def __init__(self, items, filters):
        matched = []
        for item in items:
            ok = True
            for k, v in filters.items():
                if k == "name__iexact":
                    if (getattr(item, "name", "") or "").lower() != str(v or "").lower():
                        ok = False
                        break
                elif k == "id":
                    if str(getattr(item, "id", "")) != str(v):
                        ok = False
                        break
                elif k == "disk":
                    d = getattr(item, "disk", None)
                    if (str(getattr(d, "id", "")) if d else None) != (str(getattr(v, "id", "")) if v else None):
                        ok = False
                        break
                elif k == "parent":
                    p = getattr(item, "parent", None)
                    if (str(getattr(p, "id", "")) if p else None) != (str(getattr(v, "id", "")) if v else None):
                        ok = False
                        break
                elif getattr(item, k, None) != v:
                    ok = False
                    break
            if ok:
                matched.append(item)
        super().__init__(matched)

    def first(self):
        return self[0] if self else None

    def count(self):
        return len(self)

    def update(self, **kwargs):
        return len(self)
