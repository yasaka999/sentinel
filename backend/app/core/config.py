from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "Sentinel"
    DATABASE_URL: str = "sqlite:///./sentinel.db"
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
    ]

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
    }


settings = Settings()
