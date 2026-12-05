import ast
import re
from pathlib import Path

BASE_PATH = Path(__file__).resolve().parent.parent
SERVICE_MODULES = frozenset({
    "analyze_visuals",
    "bilibili",
    "download",
    "lyrics",
    "netease",
    "netease_audio",
    "netease_auth",
    "overlay_assets",
    "pipeline",
    "playlist_service",
    "preprocess",
    "qq_music",
    "remotion_runner",
    "schema",
})
PATCH_SEAM_FILES = [
    *sorted((BASE_PATH / "api").rglob("*.py")),
    BASE_PATH / "backend" / "pipeline.py",
    BASE_PATH / "backend" / "playlist_service.py",
    BASE_PATH / "backend" / "remotion_runner.py",
]


def _python_app_files() -> list[Path]:
    return [
        BASE_PATH / "server.py",
        *sorted((BASE_PATH / "api").rglob("*.py")),
        *sorted((BASE_PATH / "backend").rglob("*.py")),
    ]


def test_no_hardcoded_absolute_paths_in_app_code():
    pattern = re.compile(r"(^/Users/|^/home/|^[A-Za-z]:\\)")
    violations = []
    for path in _python_app_files():
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and pattern.search(node.value):
                violations.append(f"{path.relative_to(BASE_PATH)}:{node.lineno}: {node.value!r}")
    assert not violations, f"Hardcoded absolute paths found (use backend.settings.settings): {violations}"


def test_patch_seams_import_backend_modules_not_functions():
    violations = []
    for path in PATCH_SEAM_FILES:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module and node.module.startswith("backend."):
                sub = node.module.split(".")[1]
                if sub in SERVICE_MODULES:
                    bad = [alias.name for alias in node.names if not alias.name[0].isupper()]
                    if bad:
                        violations.append(f"{path.relative_to(BASE_PATH)}:{node.lineno}: from {node.module} import {', '.join(bad)}")
    assert not violations, (
        "Import backend service modules as module objects (e.g. 'from backend import download as download_mod') "
        f"so test monkeypatches work: {violations}"
    )


def test_server_py_only_assembles_app():
    server_path = BASE_PATH / "server.py"
    source = server_path.read_text(encoding="utf-8")
    tree = ast.parse(source)
    top_funcs = [node.name for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))]
    assert top_funcs == ["create_app"], f"server.py should only define create_app, found: {top_funcs}"
    assert len(source.splitlines()) <= 120, "server.py must stay thin (app assembly only)"
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names = {alias.name for alias in node.names}
            assert not (names & {"subprocess", "shutil", "tempfile"}), f"server.py should not import {names}"


def test_routers_stay_thin():
    violations = []
    forbidden = {"subprocess", "shutil"}
    for path in sorted((BASE_PATH / "api" / "routers").glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    if alias.name in forbidden:
                        violations.append(f"{path.relative_to(BASE_PATH)}:{node.lineno}: import {alias.name}")
            elif isinstance(node, ast.ImportFrom) and node.module in forbidden:
                violations.append(f"{path.relative_to(BASE_PATH)}:{node.lineno}: from {node.module} import ...")
    assert not violations, f"Routers must delegate process/media work to backend/ services: {violations}"


def test_schema_uses_atomic_replace_and_strips_runtime_fields():
    from backend import schema as schema_mod

    source = (BASE_PATH / "backend" / "schema.py").read_text(encoding="utf-8")
    assert "os.replace(" in source, "backend/schema.py must persist playlist.json atomically via os.replace"
    assert "RUNTIME_SONG_FIELDS" in source
    assert len(schema_mod.RUNTIME_SONG_FIELDS) >= 5


def test_tests_are_isolated_from_real_workspace(isolated_env):
    from backend.settings import settings

    assert settings.base_dir.resolve() == isolated_env.resolve()
    assert settings.base_dir.resolve() != BASE_PATH.resolve(), (
        "Tests must never run against real playlist.json/raw/processed/covers"
    )


def test_schema_models_forbid_inf_nan():
    import inspect
    from pydantic import BaseModel
    from backend import schema as schema_mod

    exempt = {"ResolutionConfig", "IntroConfig", "SourceMedia"}
    violations = []
    for name, cls in inspect.getmembers(schema_mod, inspect.isclass):
        if issubclass(cls, BaseModel) and cls.__module__ == schema_mod.__name__ and name not in exempt:
            if cls.model_config.get("allow_inf_nan") is not False:
                violations.append(name)
    assert not violations, f"Schema models must set model_config allow_inf_nan=False: {violations}"
