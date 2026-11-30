from functools import cached_property

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    cors_origins: str = "http://localhost:3000"
    log_level: str = "INFO"
    environment: str = "development"

    # Supabase Auth. The backend validates access tokens itself:
    # - SUPABASE_URL lets it fetch the project's JWKS (asymmetric signing keys), and
    # - SUPABASE_JWT_SECRET is used instead for projects on the legacy HS256 secret.
    supabase_url: str = ""
    supabase_jwt_secret: str = ""
    supabase_jwt_audience: str = "authenticated"

    # Codeforces sync
    sync_page_size: int = 1000
    initial_sync_days: int = 0  # 0 = full history on first sync
    sync_cooldown_seconds: int = 60
    sync_stale_after_seconds: int = 600  # a "running" sync older than this is considered dead
    identity_refresh_seconds: int = 3600
    problemset_refresh_hours: int = 72

    # Handle verification
    verify_window_minutes: int = 15

    model_config = SettingsConfigDict(env_file=".env", case_sensitive=False, extra="ignore")

    @cached_property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
