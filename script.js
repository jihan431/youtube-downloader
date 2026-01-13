// Configuration - use relative URL when served from Flask
const API_BASE = '/api';

// DOM Elements
const urlInput = document.getElementById('urlInput');
const pasteBtn = document.getElementById('pasteBtn');
const fetchBtn = document.getElementById('fetchBtn');
const videoPreview = document.getElementById('videoPreview');
const downloadBtn = document.getElementById('downloadBtn');
const progressSection = document.getElementById('progressSection');
const progressFill = document.getElementById('progressFill');
const progressPercent = document.getElementById('progressPercent');
const formatTabs = document.querySelectorAll('.format-tab');
const videoFormats = document.getElementById('videoFormats');
const audioFormats = document.getElementById('audioFormats');
const faqItems = document.querySelectorAll('.faq-item');
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toastMessage');

let currentVideoId = null;
let currentVideoUrl = null;
let currentFormat = 'video';
let currentVideoTitle = null;  // Store video title for download

// Paste button functionality
pasteBtn.addEventListener('click', async () => {
    try {
        const text = await navigator.clipboard.readText();
        urlInput.value = text;
        showToast('Link berhasil di-paste!');
    } catch (err) {
        showToast('Tidak bisa mengakses clipboard');
    }
});

// Fetch button - get real video info
fetchBtn.addEventListener('click', () => {
    const url = urlInput.value.trim();
    
    if (!url) {
        showToast('Masukkan link YouTube terlebih dahulu!');
        return;
    }
    
    const videoId = extractVideoId(url);
    
    if (!videoId) {
        showToast('Link YouTube tidak valid!');
        return;
    }
    
    currentVideoId = videoId;
    currentVideoUrl = url;
    
    fetchBtn.classList.add('loading');
    fetchVideoInfo(url);
});

// Extract video ID from various YouTube URL formats
function extractVideoId(url) {
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
        /^([a-zA-Z0-9_-]{11})$/
    ];
    
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match) return match[1];
    }
    return null;
}

// Fetch video info from backend API
async function fetchVideoInfo(url) {
    try {
        const response = await fetch(`${API_BASE}/info`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });
        
        const data = await response.json();
        fetchBtn.classList.remove('loading');
        
        if (data.error) {
            // Fallback to noembed if backend fails
            fallbackFetchInfo(url);
            return;
        }
        
        displayVideoPreview({
            title: data.title,
            channel: data.channel,
            thumbnail: data.thumbnail || `https://img.youtube.com/vi/${currentVideoId}/maxresdefault.jpg`,
            duration: formatDuration(data.duration),
            views: formatViews(data.view_count),
            videoId: currentVideoId,
            qualities: data.qualities
        });
        
        showToast('Video ditemukan!');
        
    } catch (error) {
        // Fallback to noembed
        fallbackFetchInfo(url);
    }
}

// Fallback using noembed.com
async function fallbackFetchInfo(url) {
    try {
        const response = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`);
        const data = await response.json();
        
        fetchBtn.classList.remove('loading');
        
        displayVideoPreview({
            title: data.title || 'Video YouTube',
            channel: data.author_name || 'YouTube Channel',
            thumbnail: `https://img.youtube.com/vi/${currentVideoId}/maxresdefault.jpg`,
            duration: '▶',
            views: 'YouTube Video',
            videoId: currentVideoId
        });
        
        showToast('Video ditemukan! (Backend offline - download tidak tersedia)');
        
    } catch (error) {
        fetchBtn.classList.remove('loading');
        showToast('Gagal mengambil info video');
    }
}

// Format duration
function formatDuration(seconds) {
    if (!seconds) return '▶';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Format view count
function formatViews(count) {
    if (!count) return 'YouTube Video';
    if (count >= 1000000) return `${(count/1000000).toFixed(1)}M views`;
    if (count >= 1000) return `${(count/1000).toFixed(1)}K views`;
    return `${count} views`;
}

// Display video preview
function displayVideoPreview(videoData) {
    const thumbnail = document.getElementById('thumbnail');
    const videoTitle = document.getElementById('videoTitle');
    const channelName = document.getElementById('channelName');
    const viewCount = document.getElementById('viewCount');
    const duration = document.getElementById('duration');
    
    // Save title for download
    currentVideoTitle = videoData.title;
    
    thumbnail.src = videoData.thumbnail;
    thumbnail.onerror = function() {
        this.src = `https://img.youtube.com/vi/${videoData.videoId}/hqdefault.jpg`;
    };
    
    videoTitle.textContent = videoData.title;
    channelName.textContent = videoData.channel;
    viewCount.textContent = videoData.views;
    duration.textContent = videoData.duration;
    
    // Generate quality options dynamically
    generateQualityOptions(videoData.qualities);
    
    videoPreview.classList.remove('hidden');
    videoPreview.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function generateQualityOptions(qualities) {
    const videoFormats = document.getElementById('videoFormats');
    videoFormats.innerHTML = ''; // Clear existing options
    
    if (!qualities || qualities.length === 0) {
        // Fallback if no qualities found
        qualities = [720, 360];
    }
    
    qualities.forEach((height, index) => {
        // Determine labels
        let badgeClass = 'sd';
        let badgeText = 'SD';
        let descText = 'Standard';
        
        if (height >= 2160) {
            badgeClass = 'premium';
            badgeText = '4K';
            descText = 'Ultra HD';
        } else if (height >= 1440) {
            badgeClass = 'premium';
            badgeText = '2K';
            descText = 'Quad HD';
        } else if (height >= 1080) {
            badgeClass = 'hd';
            badgeText = 'HD';
            descText = 'Full HD';
        } else if (height >= 720) {
            badgeClass = 'hd';
            badgeText = 'HD';
            descText = 'HD Ready';
        } else if (height == 360) {
            descText = 'Low';
        }

        const label = document.createElement('label');
        label.className = 'format-option';
        
        // Select the first (highest) quality by default
        const checked = index === 0 ? 'checked' : '';
        
        label.innerHTML = `
            <input type="radio" name="quality" value="${height}" class="format-radio" ${checked}>
            <div class="format-card">
                <div class="format-quality">
                    <span class="quality-badge ${badgeClass}">${badgeText}</span>
                    <span class="quality-text">${height}p</span>
                </div>
                <div class="format-details">
                    <span class="format-type">MP4</span>
                    <span class="format-size">${descText}</span>
                </div>
            </div>
        `;
        
        videoFormats.appendChild(label);
    });
}

// Format tabs switching
formatTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        formatTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        
        currentFormat = tab.dataset.format;
        if (currentFormat === 'video') {
            videoFormats.classList.remove('hidden');
            audioFormats.classList.add('hidden');
        } else {
            videoFormats.classList.add('hidden');
            audioFormats.classList.remove('hidden');
        }
    });
});

// Download button - start real download
downloadBtn.addEventListener('click', async () => {
    if (!currentVideoUrl) {
        showToast('Ambil video terlebih dahulu!');
        return;
    }
    
    const selectedFormat = document.querySelector('input[name="quality"]:checked');
    if (!selectedFormat) {
        showToast('Pilih format terlebih dahulu!');
        return;
    }
    
    const quality = selectedFormat.value;
    
    progressSection.classList.remove('hidden');
    downloadBtn.disabled = true;
    downloadBtn.style.opacity = '0.6';
    
    try {
        // Start download
        const response = await fetch(`${API_BASE}/download`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                url: currentVideoUrl,
                format: currentFormat,
                quality: quality
            })
        });
        
        const data = await response.json();
        
        if (data.error) {
            throw new Error(data.error);
        }
        
        // Poll for progress
        pollProgress(data.task_id);
        
    } catch (error) {
        progressSection.classList.add('hidden');
        downloadBtn.disabled = false;
        downloadBtn.style.opacity = '1';
        showToast('Gagal download: ' + error.message);
    }
});

// Poll download progress
async function pollProgress(taskId) {
    const statusEl = document.querySelector('.progress-status');
    
    const poll = async () => {
        try {
            const response = await fetch(`${API_BASE}/progress/${taskId}`);
            const progress = await response.json();
            
            progressFill.style.width = progress.percent + '%';
            progressPercent.textContent = Math.round(progress.percent) + '%';
            
            if (progress.status === 'downloading') {
                statusEl.textContent = 'Mengunduh...';
                setTimeout(poll, 500);
            } else if (progress.status === 'processing') {
                statusEl.textContent = 'Memproses...';
                setTimeout(poll, 500);
            } else if (progress.status === 'complete') {
                statusEl.textContent = 'Selesai! Menyiapkan file...';
                showToast('Download selesai!');
                
                // Download file with proper filename
                await downloadFileWithName(taskId, progress.title, progress.ext);
                
                setTimeout(() => {
                    progressSection.classList.add('hidden');
                    downloadBtn.disabled = false;
                    downloadBtn.style.opacity = '1';
                    progressFill.style.width = '0%';
                }, 2000);
                
            } else if (progress.status === 'error') {
                throw new Error(progress.error || 'Download failed');
            } else {
                statusEl.textContent = 'Memulai...';
                setTimeout(poll, 500);
            }
            
        } catch (error) {
            progressSection.classList.add('hidden');
            downloadBtn.disabled = false;
            downloadBtn.style.opacity = '1';
            showToast('Error: ' + error.message);
        }
    };
    
    poll();
}

// Download file with proper filename
async function downloadFileWithName(taskId, title, ext) {
    // Use provided title or fallback to stored title
    let videoName = title || currentVideoTitle || 'video';
    videoName = videoName.replace(/[<>:"/\\|?*#%&{}$!'@+`=\[\]]/g, '').trim();
    if (!videoName) videoName = 'video';
    
    // Determine extension based on format
    let fileExt = ext;
    if (!fileExt) {
        fileExt = (currentFormat === 'audio') ? 'mp3' : 'mp4';
    }
    
    const filename = `${videoName}.${fileExt}`;
    console.log('Downloading as:', filename);
    
    // Direct download via link
    const downloadUrl = `${API_BASE}/file/${taskId}?filename=${encodeURIComponent(filename)}`;
    window.location.href = downloadUrl;
}

// FAQ accordion
faqItems.forEach(item => {
    const question = item.querySelector('.faq-question');
    question.addEventListener('click', () => {
        const isActive = item.classList.contains('active');
        faqItems.forEach(faq => faq.classList.remove('active'));
        if (!isActive) item.classList.add('active');
    });
});

// Toast notification
function showToast(message) {
    toastMessage.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// Enter key to fetch
urlInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') fetchBtn.click();
});

// Smooth scroll for nav links
document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
        const href = link.getAttribute('href');
        if (href.startsWith('#')) {
            e.preventDefault();
            document.querySelector(href)?.scrollIntoView({ behavior: 'smooth' });
        }
    });
});
