from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from array import array
import json
import math
import subprocess
import numpy as np
import os
import shutil
import uuid
import zipfile
import tempfile

from fastapi import UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse
from audio import split_audio

def _extract_full_waveform_peaks(audio_file):
    sample_rate = 16000
    samples_per_window = sample_rate // 100
    ffmpeg_command = [
        "ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1",
        "-ar", str(sample_rate), "-f", "f32le", "-",
    ]
    window_peaks = array("f")
    current_peak = 0.0
    current_count = 0
    remainder = b""

    audio_file.seek(0)
    with subprocess.Popen(
        ffmpeg_command, stdin=audio_file, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    ) as process:
        if process.stdout is None:
            raise RuntimeError("Could not read decoded audio")

        while block := process.stdout.read(65536):
            block = remainder + block
            complete_bytes = len(block) - len(block) % 4
            samples = np.frombuffer(block[:complete_bytes], dtype=np.float32)
            remainder = block[complete_bytes:]
            offset = 0

            while offset < len(samples):
                count = min(
                    samples_per_window - current_count, len(samples) - offset
                )
                current_peak = max(
                    current_peak,
                    float(np.max(np.abs(samples[offset:offset + count]))),
                )
                current_count += count
                offset += count

                if current_count == samples_per_window:
                    window_peaks.append(current_peak)
                    current_peak = 0.0
                    current_count = 0

        if process.wait() != 0:
            raise subprocess.CalledProcessError(process.returncode, ffmpeg_command)

    if remainder:
        raise ValueError("Decoded audio ended with an incomplete sample")
    if current_count:
        window_peaks.append(current_peak)

    samples = np.frombuffer(window_peaks, dtype=np.float32)
    chunk_size = max(1, math.ceil(len(samples) / 300))
    peaks = [
        float(np.max(samples[index:index + chunk_size]))
        for index in range(0, len(samples), chunk_size)
    ]
    max_peak = max(peaks, default=0)
    if max_peak > 0:
        peaks = [peak / max_peak for peak in peaks]
    return peaks

def _extract_sampled_waveform_peaks(audio_file, source, fd, duration):
    if duration > 3600:
        sample_count = 40
    elif duration > 600:
        sample_count = 80
    elif duration > 120:
        sample_count = 160
    else:
        sample_count = 300
    sample_duration = 0.05
    sample_rate = 16000
    samples_per_peak = round(sample_duration * sample_rate)
    interval = duration / sample_count
    command = ["ffmpeg", "-v", "error", "-filter_complex_threads", "1"]
    filters = []
    inputs = []

    for index in range(sample_count):
        start = min(
            index * interval + max(0, (interval - sample_duration) / 2),
            duration - sample_duration,
        )
        command.extend([
            "-ss", f"{start:.6f}", "-threads", "1",
            "-probesize", "200000", "-analyzeduration", "100000", "-i", source,
        ])
        filters.append(
            f"[{index}:a]aresample={sample_rate},"
            f"atrim=duration={sample_duration},asetpts=PTS-STARTPTS,"
            f"apad=pad_dur={sample_duration},atrim=duration={sample_duration}"
            f"[s{index}]"
        )
        inputs.append(f"[s{index}]")

    filters.append(f"{''.join(inputs)}concat=n={sample_count}:v=0:a=1[out]")
    command.extend([
        "-filter_complex", ";".join(filters), "-map", "[out]",
        "-ac", "1", "-ar", str(sample_rate), "-f", "f32le", "pipe:1",
    ])
    result = subprocess.run(
        command, pass_fds=(fd,), capture_output=True, check=True
    )
    samples = np.frombuffer(result.stdout, dtype=np.float32)
    samples = samples[:sample_count * samples_per_peak]
    samples = samples.reshape(sample_count, samples_per_peak)
    peaks = np.max(np.abs(samples), axis=1)
    max_peak = float(np.max(peaks, initial=0))
    if max_peak > 0:
        peaks = peaks / max_peak
    return peaks.tolist()

def extract_waveform_peaks(audio_file):
    fd = audio_file.fileno()
    source = f"/proc/self/fd/{fd}"
    if not os.path.exists(source):
        return _extract_full_waveform_peaks(audio_file)

    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-probesize", "200000",
            "-analyzeduration", "100000", "-read_intervals", "%+#1",
            "-show_entries", "format=duration,bit_rate:stream=duration,bit_rate",
            "-of", "json", source,
        ],
        pass_fds=(fd,),
        capture_output=True,
        text=True,
        check=True,
    )
    probe_data = json.loads(probe.stdout)
    media_info = probe_data.get("format", {})
    try:
        duration = float(media_info.get("duration", ""))
    except (TypeError, ValueError):
        duration = 0

    if duration <= 0:
        try:
            bitrate = int(
                media_info.get("bit_rate")
                or next(
                    (
                        stream.get("bit_rate")
                        for stream in probe_data.get("streams", [])
                        if stream.get("bit_rate")
                    ),
                    0,
                )
                or 0
            )
        except (TypeError, ValueError):
            bitrate = 0
        if bitrate:
            duration = os.fstat(fd).st_size * 8 / bitrate

    if duration <= 60 or duration <= 0:
        return _extract_full_waveform_peaks(audio_file)
    return _extract_sampled_waveform_peaks(audio_file, source, fd, duration)

def get_audio_duration(audio_path, audio_fd=None):
    command = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", audio_path,
    ]
    process_options = {
        "capture_output": True,
        "text": True,
        "check": True,
    }
    if audio_fd is not None:
        process_options["pass_fds"] = (audio_fd,)

    result = subprocess.run(
        command,
        **process_options,
    )
    try:
        duration = float(result.stdout.strip())
    except ValueError as error:
        raise HTTPException(400, "Could not read audio duration.") from error
    if not math.isfinite(duration) or duration <= 0:
        raise HTTPException(400, "Audio duration is invalid.")
    return duration

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def home():
    return {"message": "Audio Splitter Backend is running!"}

@app.post("/WaveForm")
def WaveForm(file: UploadFile = File(...)):
    peaks = extract_waveform_peaks(file.file)
    return {"peaks": peaks}

@app.post("/split")
async def split_endpoint(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    part_size_mb: int = Form(...)
):
    if part_size_mb <= 0:
        raise HTTPException(400, "Invalid part size")

    if not file.filename.lower().endswith(".mp3"):
        raise HTTPException(400, "Only MP3 files are supported")

    temp_dir = tempfile.mkdtemp()

    try:
        input_file = os.path.join(temp_dir, "input.mp3")

        # Upload ko disk par stream karo
        with open(input_file, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        output_dir = os.path.join(temp_dir, "parts")

        # Audio split karo
        parts = split_audio(input_file, output_dir, part_size_mb)

        # Parts ko ZIP mein rakho
        zip_path = os.path.join(temp_dir, "audio_parts.zip")

        with zipfile.ZipFile(zip_path, "w") as zip_file:
            for part in parts:
                zip_file.write(part, os.path.basename(part))

        background_tasks.add_task(shutil.rmtree, temp_dir, True)

        return FileResponse(
            zip_path,
            filename="audio_parts.zip",
            media_type="application/zip",
            background=background_tasks
        )

    except Exception as e:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(500, str(e))

    finally:
        await file.close()

@app.post("/extract-section")
def extract_selected_section(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    start: float = Form(...),
    end: float = Form(...),
):
    if not math.isfinite(start) or not math.isfinite(end) or start < 0 or end <= start:
        raise HTTPException(400, "Selected section times are invalid.")

    temp_dir = tempfile.mkdtemp()
    keep_temp_dir = False
    try:
        input_file = os.path.join(temp_dir, "input_audio")
        input_fd = file.file.fileno()
        input_source = f"/proc/self/fd/{input_fd}"
        pass_fds = (input_fd,) if os.path.exists(input_source) else ()
        if not pass_fds:
            file.file.seek(0)
            with open(input_file, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)
            input_source = input_file

        audio_duration = get_audio_duration(
            input_source, input_fd if pass_fds else None
        )
        if end > audio_duration:
            raise HTTPException(400, "Selected section is past the end of the audio.")

        output_file = os.path.join(temp_dir, "audio_part_1.mp3")
        subprocess.run(
            [
                "ffmpeg", "-v", "error", "-y",
                "-ss", f"{start:.6f}", "-threads", "1", "-i", input_source,
                "-t", f"{end - start:.6f}",
                "-map", "0:a:0", "-vn",
                "-c:a", "libmp3lame", "-q:a", "2", "-threads", "1", output_file,
            ],
            pass_fds=pass_fds,
            capture_output=True,
            check=True,
        )

        background_tasks.add_task(shutil.rmtree, temp_dir, True)
        keep_temp_dir = True
        return FileResponse(
            output_file,
            filename="audio_part_1.mp3",
            media_type="audio/mpeg",
            background=background_tasks,
        )
    finally:
        if not keep_temp_dir:
            shutil.rmtree(temp_dir, ignore_errors=True)
        file.file.close()
