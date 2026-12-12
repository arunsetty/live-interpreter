#!/bin/sh
# Turns the frames from record.mjs into docs/demo.mp4 (1920x1080, h264) and docs/demo.gif (the phone only,
# about 9 MB), plus a contact sheet of 10 frames in scripts/demo/.out/contact.png. Check that sheet and one
# full-size frame before committing: the app must fill the phone frame and the text must be sharp.
set -e
cd "$(dirname "$0")/.out"
DOCS=../../../docs
# Each frame is shown for as long as it was on screen during the recording.
node -e '
const f=require("./frames.json");let o="";for(let i=0;i<f.length;i++){const d=i+1<f.length?f[i+1][1]-f[i][1]:0.5;o+=`file ${f[i][0]}\nduration ${Math.max(d,0.001).toFixed(4)}\n`;}o+=`file ${f.at(-1)[0]}\n`;require("fs").writeFileSync("list.txt",o)'
ffmpeg -v error -y -f concat -safe 0 -i list.txt -vf "fps=60,scale=1920:1080:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 16 -movflags +faststart $DOCS/demo.mp4
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $DOCS/demo.mp4); echo "demo.mp4: ${D}s"
# GIF: the phone cropped out of the stage, 10 fps, 340 px wide, 112 colours.
ffmpeg -v error -y -i $DOCS/demo.mp4 -vf "crop=476:978:1160:51,fps=10,scale=340:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=112:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle" $DOCS/demo.gif
ls -l $DOCS/demo.gif | awk '{print "demo.gif: " $5 " bytes"}'
i=0; for t in $(node -e "const d=$D;console.log(Array.from({length:10},(_,i)=>(1+i*(d-2)/9).toFixed(1)).join(' '))"); do ffmpeg -v error -y -ss $t -i $DOCS/demo.mp4 -frames:v 1 -vf scale=640:-1 s$i.png; i=$((i+1)); done
ffmpeg -v error -y -i s0.png -i s1.png -i s2.png -i s3.png -i s4.png -filter_complex vstack=5 colA.png
ffmpeg -v error -y -i s5.png -i s6.png -i s7.png -i s8.png -i s9.png -filter_complex vstack=5 colB.png
ffmpeg -v error -y -i colA.png -i colB.png -filter_complex hstack contact.png
echo "contact sheet: scripts/demo/.out/contact.png"
