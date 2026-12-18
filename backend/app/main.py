from fastapi import FastAPI

app = FastAPI(title="UDAAN API")


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok"}
