from fastapi import FastAPI

app = FastAPI(title="UDAAN Backend")

@app.get("/health")
def health_check():
    return {"status": "ok"}
