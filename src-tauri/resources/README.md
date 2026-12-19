# Desktop runtime resources

Release bundles expect the following files in this directory:

- `jre/bin/java`, `jre/bin/javac` (or `jre/bin/java.exe`, `jre/bin/javac.exe` on Windows)
- `ffmpeg/bin/ffmpeg`, `ffmpeg/bin/ffprobe` (or `.exe` on Windows)
- `fonts/NotoSansSC-Regular.otf` (or another CJK font)

Run `npm run desktop:runtime` before packaging to populate the resources for the current platform.
During development, FocusCode falls back to `FOCUSCODE_JRE`, `FOCUSCODE_FFMPEG`, `FOCUSCODE_FONT`, and the system PATH.
