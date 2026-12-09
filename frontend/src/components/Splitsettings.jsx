import { useEffect, useRef, useState } from "react";

function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
    const totalSeconds = Math.floor(seconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = (seconds % 60).toFixed(2).padStart(5, "0");

    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, "0")}:${remainingSeconds}`;
    }
    return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatFileSize(bytes) {
    const kilobyte = 1024;
    const megabyte = kilobyte * 1024;
    const gigabyte = megabyte * 1024;

    if (bytes >= gigabyte) {
        const gigabytes = Math.floor(bytes / gigabyte);
        const remainingMegabytes = Math.floor((bytes % gigabyte) / megabyte);
        return remainingMegabytes > 0
            ? `${gigabytes} GB (${remainingMegabytes} MB)`
            : `${gigabytes} GB`;
    }

    if (bytes >= megabyte) {
        const megabytes = Math.floor(bytes / megabyte);
        const remainingKilobytes = Math.floor((bytes % megabyte) / kilobyte);
        return remainingKilobytes > 0
            ? `${megabytes} MB (${remainingKilobytes} KB)`
            : `${megabytes} MB`;
    }

    return `${Math.floor(bytes / kilobyte)} KB`;
}

function SplitSettings({ file }) {
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [selection, setSelection] = useState(null);
    const [selectionPreview, setSelectionPreview] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");
    const [exportSuccess, setExportSuccess] = useState("");
    const [playbackError, setPlaybackError] = useState("");
    const audioRef = useRef(null);
    const timelineRef = useRef(null);
    const dragRef = useRef(null);

    useEffect(() => {
        if (!file) return undefined;

        const url = URL.createObjectURL(file);
        const audio = audioRef.current;
        audio.src = url;
        audio.load();

        return () => {
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
            URL.revokeObjectURL(url);
        };
    }, [file]);

    const seekTo = (time) => {
        const nextTime = Math.max(0, Math.min(time, duration));
        setCurrentTime(nextTime);
        if (audioRef.current && Number.isFinite(duration)) {
            audioRef.current.currentTime = nextTime;
        }
    };

    const getTimeFromPointer = (event) => {
        if (!timelineRef.current || duration <= 0) return 0;
        const bounds = timelineRef.current.getBoundingClientRect();
        const progress = Math.max(
            0,
            Math.min(1, (event.clientX - bounds.left) / bounds.width)
        );
        return progress * duration;
    };

    const handlePointerDown = (event) => {
        if (event.button !== 0 || !duration) return;

        const isPlayhead = event.target.closest("[data-playhead]") !== null;
        const time = getTimeFromPointer(event);
        dragRef.current = {
            mode: isPlayhead ? "playhead" : "selection",
            startTime: time
        };
        event.currentTarget.setPointerCapture(event.pointerId);

        if (isPlayhead) {
            seekTo(time);
        } else {
            setSelectionPreview({ start: time, end: time });
        }
        event.preventDefault();
    };

    const handlePointerMove = (event) => {
        if (!dragRef.current) return;
        const time = getTimeFromPointer(event);

        if (dragRef.current.mode === "playhead") {
            seekTo(time);
        } else {
            setSelectionPreview({
                start: Math.min(dragRef.current.startTime, time),
                end: Math.max(dragRef.current.startTime, time)
            });
        }
    };

    const handlePointerUp = (event) => {
        if (!dragRef.current) return;
        const drag = dragRef.current;
        const endTime = getTimeFromPointer(event);
        dragRef.current = null;

        if (drag.mode === "selection") {
            const start = Math.min(drag.startTime, endTime);
            const end = Math.max(drag.startTime, endTime);
            if (end - start < 0.1) {
                seekTo(drag.startTime);
            } else {
                setSelection({ start, end });
                setExportError("");
                setExportSuccess("");
            }
        }
        setSelectionPreview(null);
    };

    const handlePointerCancel = () => {
        dragRef.current = null;
        setSelectionPreview(null);
    };

    const handleTimelineKeyDown = (event) => {
        if (event.key === "ArrowLeft") {
            seekTo(currentTime - 5);
        } else if (event.key === "ArrowRight") {
            seekTo(currentTime + 5);
        } else if (event.key === "Home") {
            seekTo(0);
        } else if (event.key === "End") {
            seekTo(duration);
        } else {
            return;
        }
        event.preventDefault();
    };

    const togglePlayback = async () => {
        if (!audioRef.current) return;
        setPlaybackError("");
        if (audioRef.current.paused) {
            try {
                await audioRef.current.play();
            } catch (error) {
                setPlaybackError(
                    error instanceof Error ? error.message : "Audio could not be played."
                );
            }
        } else {
            audioRef.current.pause();
        }
    };

    const handleDownloadSelection = async () => {
        if (!file || !selection || exporting) return;
        setExporting(true);
        setExportError("");
        setExportSuccess("");

        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("start", String(selection.start));
            formData.append("end", String(selection.end));

            const response = await fetch("http://127.0.0.1:8001/extract-section", {
                method: "POST",
                body: formData
            });
            if (!response.ok) {
                const errorBody = await response.text();
                throw new Error(errorBody || `Export failed (${response.status})`);
            }

            const mp3 = await response.blob();
            const url = URL.createObjectURL(mp3);
            const link = document.createElement("a");
            link.href = url;
            link.download = "audio_part_1.mp3";
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setExportSuccess("audio_part_1.mp3 downloaded.");
        } catch (error) {
            setExportError(
                error instanceof Error ? error.message : "Selected audio could not be downloaded."
            );
        } finally {
            setExporting(false);
        }
    };

    if (!file) return null;

    const selectedDuration = selection ? selection.end - selection.start : 0;
    const averageBitrate = duration > 0 ? (file.size * 8) / duration : 0;
    const estimatedSelectedSizeBytes = (averageBitrate * selectedDuration) / 8;
    const sizeMessage = selection
        ? `Selected Size: ${formatFileSize(estimatedSelectedSizeBytes)} (estimated)`
        : `File Size: ${formatFileSize(file.size)}`;
    const currentProgress = duration > 0 ? (currentTime / duration) * 100 : 0;

    return (
        <>
            <div className="mb-6 w-full min-w-0 overflow-hidden rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50 p-8 text-center">
                <span className="block min-w-0 truncate text-base font-medium text-slate-600">
                    {sizeMessage}
                </span>
            </div>

            <audio
                ref={audioRef}
                preload="metadata"
                className="hidden"
                onLoadedMetadata={(event) => {
                    const length = event.currentTarget.duration;
                    if (Number.isFinite(length)) {
                        setDuration((current) => current === length ? current : length);
                    }
                }}
                onDurationChange={(event) => {
                    const length = event.currentTarget.duration;
                    if (Number.isFinite(length)) {
                        setDuration((current) => current === length ? current : length);
                    }
                }}
                onTimeUpdate={(event) => {
                    const time = event.currentTarget.currentTime;
                    setCurrentTime((current) => current === time ? current : time);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={() => setPlaybackError("Audio could not be loaded in this browser.")}
            />

            <div className="mb-3 flex items-center justify-between gap-4">
                <button
                    type="button"
                    onClick={togglePlayback}
                    disabled={!duration}
                    className="rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {isPlaying ? "Pause" : "Play"}
                </button>
                <span className="font-mono text-sm text-slate-700" aria-live="off">
                    {formatTime(currentTime)} / {formatTime(duration)}
                </span>
            </div>

            <div className="mb-2 h-20 w-full overflow-hidden rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50 p-3">
                <div
                    ref={timelineRef}
                    role="slider"
                    aria-label="Audio timeline. Click to seek, drag to select."
                    aria-valuemin={0}
                    aria-valuemax={duration}
                    aria-valuenow={currentTime}
                    aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
                    tabIndex={0}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    onKeyDown={handleTimelineKeyDown}
                    className="relative h-full w-full touch-none select-none overflow-hidden rounded-lg bg-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 bg-blue-200"
                        style={{ width: `${currentProgress}%` }}
                    />
                    {selection && (
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 z-10 border-x border-cyan-700 bg-cyan-400/60"
                            style={{
                                left: `${(selection.start / duration) * 100}%`,
                                width: `${((selection.end - selection.start) / duration) * 100}%`
                            }}
                        />
                    )}
                    {selectionPreview && (
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 z-10 border-x border-cyan-700 bg-cyan-400/40"
                            style={{
                                left: `${(selectionPreview.start / duration) * 100}%`,
                                width: `${((selectionPreview.end - selectionPreview.start) / duration) * 100}%`
                            }}
                        />
                    )}
                    <div
                        data-playhead
                        aria-hidden="true"
                        className="absolute inset-y-0 z-20 w-3 -translate-x-1/2 cursor-ew-resize"
                        style={{ left: `${currentProgress}%` }}
                    >
                        <div className="mx-auto h-full w-0.5 bg-red-600" />
                        <div className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-red-600" />
                    </div>
                </div>
            </div>

            <div className="mb-5 flex justify-between text-xs text-slate-500">
                <span>{formatTime(0)}</span>
                <span>{formatTime(duration)}</span>
            </div>

            {playbackError && (
                <p className="mb-3 text-sm text-red-700">{playbackError}</p>
            )}

            <button
                type="button"
                onClick={handleDownloadSelection}
                disabled={!selection || exporting}
                className="mb-3 w-full rounded-xl bg-cyan-700 p-3 font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {exporting ? "Creating MP3..." : "Download"}
            </button>
            {exportError && <p className="mb-3 text-sm text-red-700">{exportError}</p>}
            {exportSuccess && <p className="mb-3 text-sm text-green-700">{exportSuccess}</p>}
        </>
    );
}

export default SplitSettings;
