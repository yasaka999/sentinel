from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "Sentinel"
    DATABASE_URL: str = "sqlite:///./sentinel.db"
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
    ]

    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: str = "changeme"
    JWT_SECRET_KEY: str = "change-this-to-a-random-secret"
    JWT_EXPIRE_MINUTES: int = 480

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
    }


settings = Settings()
