import subprocess, os, imageio_ffmpeg
ff = imageio_ffmpeg.get_ffmpeg_exe()
SRC = r"C:/Users/liu23/Desktop/文旅项目/32fd0bd51b80bfe827c66aeac2b50761_raw.mp4"
OUT = os.path.abspath("public/assets/video")
os.makedirs(OUT, exist_ok=True)
jobs = [
  ("cam1.mp4", "scale=1280:720", None),
  ("cam2.mp4", "crop=896:504:250:120,scale=1280:720", None),
  ("cam3.mp4", "crop=960:540:80:100,scale=1280:720,eq=brightness=-0.04:saturation=1.05", None),
]
for name, vf, _ in jobs:
    out = os.path.join(OUT, name)
    cmd = [ff, "-y", "-i", SRC, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "medium",
           "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # 封面
    poster = os.path.join(OUT, name.replace('.mp4', '.jpg'))
    subprocess.run([ff, "-y", "-ss", "2.5", "-i", out, "-frames:v", "1", "-q:v", "4", poster],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(name, round(os.path.getsize(out)/1e6, 2), "MB")
