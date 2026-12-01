import json
import shutil
import tempfile
import unittest
from pathlib import Path

from scripts import prepare_browser_bundle as pbb


class PrepareBrowserBundleTests(unittest.TestCase):
    def test_public_release_syncs_official_and_fusion_and_excludes_universal(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            source_models = tmp_root / "src_models"
            fusion_src = source_models / "fusion_v7"
            universal_src = source_models / "universal"
            fusion_src.mkdir(parents=True)
            universal_src.mkdir(parents=True)
            for name in ("config.json", "direct.onnx", "crop.onnx"):
                (fusion_src / name).write_bytes(b"fusion-placeholder")
            for name in ("custom.onnx", "charsets.json"):
                (universal_src / name).write_bytes(b"custom-placeholder")

            dest_models = tmp_root / "staged_extension" / "models"
            stale_universal = dest_models / "universal"
            stale_universal.mkdir(parents=True)
            (stale_universal / "custom.onnx").write_bytes(b"stale")

            manifest = pbb.sync_local_models(
                source_models_root=source_models,
                dest_dir=dest_models,
                public_release=True,
            )

            self.assertEqual(manifest["public_redistributable"], True)
            self.assertEqual(manifest["local_only"], False)
            self.assertIn("official", manifest["bundles"])
            self.assertIn("fusion_v7", manifest["bundles"])
            self.assertNotIn("universal", manifest["bundles"])
            self.assertFalse(stale_universal.exists())
            self.assertTrue((dest_models / "official" / "common_old.onnx").is_file())
            self.assertTrue((dest_models / "official" / "charset.json").is_file())
            self.assertTrue((dest_models / "fusion_v7" / "direct.onnx").is_file())
            self.assertTrue((dest_models / "fusion_v7" / "crop.onnx").is_file())

            written = json.loads((dest_models / "bundle_manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(written["public_redistributable"], True)
            self.assertNotIn("universal", written["bundles"])

    def test_local_sync_includes_optional_universal_when_present(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            source_models = tmp_root / "src_models"
            universal_src = source_models / "universal"
            universal_src.mkdir(parents=True)
            (universal_src / "custom.onnx").write_bytes(b"custom")
            (universal_src / "charsets.json").write_text('{"charset":["","A"]}', encoding="utf-8")

            dest_models = tmp_root / "dest_models"
            manifest = pbb.sync_local_models(
                source_models_root=source_models,
                dest_dir=dest_models,
                public_release=False,
            )
            self.assertEqual(manifest["public_redistributable"], False)
            self.assertIn("universal", manifest["bundles"])
            self.assertTrue((dest_models / "universal" / "custom.onnx").is_file())


if __name__ == "__main__":
    unittest.main()
