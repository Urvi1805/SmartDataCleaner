from fastapi import FastAPI, UploadFile, File
from fastapi.responses import FileResponse
from cleaner import analyze_data, clean_data
import shutil
import os

app = FastAPI()

# Create folders if they don't exist
os.makedirs("uploads", exist_ok=True)
os.makedirs("cleaned", exist_ok=True)


@app.post("/upload")
async def upload_file(file: UploadFile = File(...)):

    file_path = f"uploads/{file.filename}"

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    result = analyze_data(file_path)

    return result


@app.post("/clean")
async def clean_file(file: UploadFile = File(...)):

    input_path = f"uploads/{file.filename}"

    output_path = f"cleaned/cleaned_{file.filename}"

    # Save uploaded file
    with open(input_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    # Clean dataset
    clean_data(input_path, output_path)

    return FileResponse(
        output_path,
        media_type="text/csv",
        filename=f"cleaned_{file.filename}"
    )