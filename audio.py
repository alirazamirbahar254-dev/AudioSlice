# import subprocess
# import json

# result = subprocess.run(["ffprobe","-i","/home/ali-raza/Downloads/compiled.mp3","-show_entries","format = duration,bit_rate","-of","json"],
#                capture_output=True, #to store the of program
#                text=True,            #to make readable out in terminal
#                )

# input_file = "/home/ali-raza/Downloads/compiled.mp3"
# print(result.stdout) #stdout means Standard Output.
# # print(result.stderr) #command ka error ya diagnostic output.

# data = json.loads(result.stdout)
# duration = float(data["format"]["duration"])
# bit_rate = int(data["format"]["bit_rate"])

# file_size = (1024*1024*1024)
# part_duration = (file_size*8)/bit_rate
# hours = (67108.864/3600)
# minuts= (0.64135111111111*60)
# seconds=(0.481066 * 60)

# subprocess.run(["ffmpeg","-i",input_file,"-t",str(part_duration),"-c","copy","part_1.mp3"])

# first_file = (1030*1024*1024)
# second_duration = (first_file * 8)/bit_rate
# subprocess.run(["ffmpeg","-ss",str(part_duration),"-i",input_file,"-t",str(second_duration),"-c","copy","part_2.mp3"])

# remaining_duration = duration - (part_duration + second_duration)
# start_time = part_duration + second_duration
# subprocess.run(["ffmpeg","-ss",str(start_time),"-i",input_file,"-t",str(remaining_duration),"-c","copy","part_3.mp3"])

# print(duration)
# print(bit_rate)
# print(file_size)
# print(part_duration)
# print(f"""{int(hours)}:{int(minuts)}:{int(seconds)}""")
# print(f"remaining_duration{remaining_duration}")
# print(f"start_time{start_time}")

