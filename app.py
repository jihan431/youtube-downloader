from flask import Flask, request, jsonify, send_file, Response, send_from_directory
from flask_cors import CORS
import yt_dlp
import os
import tempfile
import threading
import uuid
import json

# Get the directory where app.py is located
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__, static_folder=BASE_DIR)
CORS(app)

# Serve index.html at root
@app.route('/')
def index():
    return send_from_directory(BASE_DIR, 'index.html')

# Serve static files (css, js)
@app.route('/<path:filename>')
def serve_static(filename):
    if filename in ['style.css', 'script.js']:
        return send_from_directory(BASE_DIR, filename)
    return "Not found", 404

# Store download progress
download_progress = {}

# Download directory
DOWNLOAD_DIR = os.path.join(os.path.dirname(__file__), 'downloads')
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

def progress_hook(d, task_id):
    """Update download progress"""
    if d['status'] == 'downloading':
        total = d.get('total_bytes') or d.get('total_bytes_estimate', 0)
        downloaded = d.get('downloaded_bytes', 0)
        if total > 0:
            percent = (downloaded / total) * 100
            download_progress[task_id] = {
                'status': 'downloading',
                'percent': round(percent, 1),
                'speed': d.get('speed', 0),
                'eta': d.get('eta', 0)
            }
    elif d['status'] == 'finished':
        download_progress[task_id] = {
            'status': 'processing',
            'percent': 100
        }

@app.route('/api/info', methods=['POST'])
def get_video_info():
    """Get video information"""
    data = request.json
    url = data.get('url')
    
    if not url:
        return jsonify({'error': 'URL is required'}), 400
    
    try:
        ydl_opts = {
            'quiet': True,
            'no_warnings': True,
            'extract_flat': False,
            'cookiefile': os.path.join(BASE_DIR, 'cookies.txt'),  # Use cookies file
        }
        
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            
            # Get available video qualities
            qualities = set()
            for f in info.get('formats', []):
                if f.get('vcodec') != 'none':
                    height = f.get('height')
                    if height:
                        qualities.add(height)
            
            # Sort qualities descending
            sorted_qualities = sorted(list(qualities), reverse=True)
            
            return jsonify({
                'success': True,
                'title': info.get('title'),
                'channel': info.get('uploader'),
                'duration': info.get('duration'),
                'thumbnail': info.get('thumbnail'),
                'view_count': info.get('view_count'),
                'qualities': sorted_qualities
            })
            
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/download', methods=['POST'])
def start_download():
    """Start video download"""
    data = request.json
    url = data.get('url')
    format_type = data.get('format', 'video')  # video or audio
    quality = data.get('quality', '720')
    
    if not url:
        return jsonify({'error': 'URL is required'}), 400
    
    task_id = str(uuid.uuid4())
    download_progress[task_id] = {'status': 'starting', 'percent': 0}
    
    def download_task():
        try:
            if format_type == 'audio':
                ydl_opts = {
                    'format': 'bestaudio/best',
                    'postprocessors': [{
                        'key': 'FFmpegExtractAudio',
                        'preferredcodec': 'mp3',
                        'preferredquality': quality,
                    }],
                    'outtmpl': os.path.join(DOWNLOAD_DIR, f'{task_id}.%(ext)s'),
                    'progress_hooks': [lambda d: progress_hook(d, task_id)],
                    'quiet': True,
                    'cookiefile': os.path.join(BASE_DIR, 'cookies.txt'),
                }
                expected_ext = 'mp3'
            else:
                ydl_opts = {
                    'format': f'bestvideo[height<={quality}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<={quality}]+bestaudio/best[height<={quality}]/best',
                    'merge_output_format': 'mp4',
                    'outtmpl': os.path.join(DOWNLOAD_DIR, f'{task_id}.%(ext)s'),
                    'progress_hooks': [lambda d: progress_hook(d, task_id)],
                    'quiet': True,
                    'cookiefile': os.path.join(BASE_DIR, 'cookies.txt'),
                    'postprocessors': [{
                        'key': 'FFmpegVideoConvertor',
                        'preferedformat': 'mp4',
                    }],
                    'postprocessor_args': {
                        'FFmpegVideoConvertor': ['-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
                    },
                }
                expected_ext = 'mp4'
            
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                title = info.get('title', 'video')
                
                # Find the actual downloaded file
                actual_filename = f'{task_id}.{expected_ext}'
                actual_filepath = os.path.join(DOWNLOAD_DIR, actual_filename)
                
                # Check if file exists, if not try to find it
                if not os.path.exists(actual_filepath):
                    # Look for any file starting with task_id
                    for f in os.listdir(DOWNLOAD_DIR):
                        if f.startswith(task_id):
                            actual_filename = f
                            break
                
                download_progress[task_id] = {
                    'status': 'complete',
                    'percent': 100,
                    'filename': actual_filename,
                    'title': title,
                    'ext': expected_ext
                }
                
        except Exception as e:
            download_progress[task_id] = {
                'status': 'error',
                'error': str(e)
            }
    
    thread = threading.Thread(target=download_task)
    thread.start()
    
    return jsonify({'task_id': task_id})

@app.route('/api/progress/<task_id>')
def get_progress(task_id):
    """Get download progress"""
    progress = download_progress.get(task_id, {'status': 'unknown'})
    return jsonify(progress)

@app.route('/api/file/<task_id>')
def download_file(task_id):
    """Download the file"""
    progress = download_progress.get(task_id)
    
    if not progress or progress.get('status') != 'complete':
        return jsonify({'error': 'File not ready'}), 404
    
    filename = progress.get('filename')
    filepath = os.path.join(DOWNLOAD_DIR, filename)
    
    if not os.path.exists(filepath):
        return jsonify({'error': 'File not found'}), 404
    
    title = progress.get('title', 'video')
    ext = progress.get('ext', filename.rsplit('.', 1)[-1])
    
    # Clean filename - remove special characters
    safe_title = "".join(c for c in title if c.isalnum() or c in (' ', '-', '_', '.')).strip()
    if not safe_title:
        safe_title = 'video'
    
    download_filename = f"{safe_title}.{ext}"
    
    # Use explicit response with headers
    from flask import make_response
    with open(filepath, 'rb') as f:
        response = make_response(f.read())
    
    response.headers['Content-Type'] = 'application/octet-stream'
    response.headers['Content-Disposition'] = f'attachment; filename="{download_filename}"'
    
    return response

if __name__ == '__main__':
    print("🚀 YouTube Downloader Backend")
    print("📍 Server running at http://localhost:5000")
    print("=" * 40)
    app.run(debug=True, port=5000)
