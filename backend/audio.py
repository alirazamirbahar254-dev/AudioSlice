import subprocess
import json
import os

def split_audio(input_file, output_dir, part_size_mb):

    os.makedirs(output_dir, exist_ok=True)

    # Audio information
    result = subprocess.run(
        [
            "ffprobe",
            "-v", "error",
            "-i", input_file,
            "-show_entries", "format=duration,bit_rate",
            "-of", "json"
        ],
        
        capture_output=True,
        text=True,
        check=True
    )

    data = json.loads(result.stdout)

    duration = float(data["format"]["duration"])
    bit_rate = int(data["format"]["bit_rate"])

    # Calculate part duration
    part_size = part_size_mb * 1024 * 1024
    part_duration = (part_size * 8) / bit_rate

    start_time = 0
    part_number = 1
    output_files = []

    while start_time < duration:

        remaining = duration - start_time
        current_duration = min(part_duration, remaining)

        output_file = os.path.join(
            output_dir,
            f"part_{part_number}.mp3"
        )

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-ss", str(start_time),
                "-i", input_file,
                "-t", str(current_duration),
                "-map", "0:a:0",
                "-c", "copy",
                output_file
            ],
            capture_output=True,
            text=True,
            check=True
        )

        output_files.append(output_file)

        start_time += current_duration
        part_number += 1

    return output_files