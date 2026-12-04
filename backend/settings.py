from __future__ import annotations

import os
from ipaddress import IPv4Address
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Settings:
    base_dir: Path = PROJECT_ROOT
    web_dir: Path = field(default_factory=lambda: PROJECT_ROOT / "web")
    covers_dir: Path = field(default_factory=lambda: PROJECT_ROOT / "covers")
    playlist_file: Path = field(default_factory=lambda: PROJECT_ROOT / "playlist.json")
    bili_cookies_file: Path = field(default_factory=lambda: PROJECT_ROOT / "cookies.txt")
    web_port: int = field(default_factory=lambda: int(os.environ.get("MRV_WEB_PORT", "8022")))
    studio_port: int = field(default_factory=lambda: int(os.environ.get("MRV_STUDIO_PORT", "3022")))

    batch_download_workers: int = 3
    batch_media_limit: int = 2

    allowed_origins: tuple[str, ...] = field(default_factory=lambda: tuple(
        value.strip() for value in os.environ.get("MRV_ALLOWED_ORIGINS", "").split(",") if value.strip() and value.strip() != "*"
    ))

    @property
    def lan_host(self) -> str:
        value = os.environ.get("MRV_LAN_HOST", "").strip()
        if not value:
            return ""
        address = IPv4Address(value)
        if not (address.is_private or address.is_link_local) or address.is_unspecified:
            raise ValueError("MRV_LAN_HOST must be a private IPv4 address")
        return str(address)

    @property
    def netease_cookies_file(self) -> Path:
        return self.base_dir / "netease_cookies.json"

    @property
    def raw_dir(self) -> Path:
        return self.base_dir / "raw"

    @property
    def processed_dir(self) -> Path:
        return self.base_dir / "processed"

    @property
    def audio_dir(self) -> Path:
        return self.base_dir / "audio"

    @property
    def lyrics_dir(self) -> Path:
        return self.base_dir / "lyrics"

    @property
    def overlays_dir(self) -> Path:
        return self.base_dir / "overlays"

    @property
    def output_dir(self) -> Path:
        return self.base_dir / "output"

    @property
    def remotion_dir(self) -> Path:
        return self.base_dir / "remotion"

    @property
    def remotion_bundle_cache_dir(self) -> Path:
        return self.remotion_dir / ".remotion" / "export-bundles"

    @property
    def projects_dir(self) -> Path:
        return Path(self.playlist_file).parent / "playlist_projects"

    def ensure_dirs(self) -> None:
        for path in (
            self.base_dir,
            self.web_dir,
            self.covers_dir,
            self.raw_dir,
            self.processed_dir,
            self.audio_dir,
            self.lyrics_dir,
            self.overlays_dir,
            self.output_dir,
        ):
            Path(path).mkdir(parents=True, exist_ok=True)


settings = Settings()
