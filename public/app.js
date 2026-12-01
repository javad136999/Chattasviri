const landingScreen = document.getElementById('landing-screen');
const chatScreen = document.getElementById('chat-screen');
const joinForm = document.getElementById('join-form');
const nameInput = document.getElementById('display-name');
const nameCount = document.getElementById('name-count');
const localName = document.getElementById('local-name');
const remoteVideo = document.getElementById('remote-video');
const localVideo = document.getElementById('local-video');
const remoteCard = document.getElementById('remote-card');
const localCard = document.getElementById('local-card');
const localEmpty = document.getElementById('local-empty');
const peerName = document.getElementById('peer-name');
const remotePlaceholderTitle = document.getElementById('remote-placeholder-title');
const remotePlaceholderText = document.getElementById('remote-placeholder-text');
const sessionState = document.getElementById('session-state');
const sessionStateText = document.getElementById('session-state-text');
const statusTitle = document.getElementById('status-title');
const statusDetail = document.getElementById('status-detail');
const sidebarTitle = document.getElementById('sidebar-title');
const sidebarDescription = document.getElementById('sidebar-description');
const connectionChipText = document.getElementById('connection-chip-text');
const toast = document.getElementById('toast');
const nextButton = document.getElementById('next-button');
const micButton = document.getElementById('mic-button');
const cameraButton = document.getElementById('camera-button');
const exitButton = document.getElementById('exit-button');
const hangupButton = document.getElementById('hangup-button');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-input');
const messageList = document.getElementById('message-list');
const textChatStatus = document.getElementById('text-chat-status');

let socket = null;
let socketPromise = null;
let peerConnection = null;
let localStream = null;
let displayName = '';
let currentPeerName = '';
let toastTimer = null;
let state = 'idle';

const icons = {
  micOn: '♩',
  micOff: '×',
  cameraOn: '◉',
  cameraOff: '×',
};

function clearMessages() {
  messageList.replaceChildren();
}

function appendMessage(text, sender, mine = false) {
  const item = document.createElement('div');
  item.className = `message-bubble ${mine ? 'mine' : 'theirs'}`;
  const meta = document.createElement('span');
  meta.className = 'message-meta';
  meta.textContent = mine ? 'تو' : (sender || 'طرف مقابل');
  const body = document.createElement('p');
  body.textContent = text;
  item.append(meta, body);
  messageList.appendChild(item);
  messageList.scrollTop = messageList.scrollHeight;
}

function appendSystemMessage(text) {
  const item = document.createElement('div');
  item.className = 'message-system';
  item.textContent = text;
  messageList.appendChild(item);
  messageList.scrollTop = messageList.scrollHeight;
}

function setTextChatEnabled(enabled, status) {
  messageInput.disabled = !enabled;
  textChatStatus.textContent = status;
  if (enabled) messageInput.focus();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

function setSessionState(nextState, message) {
  state = nextState;
  sessionState.classList.remove('is-connected', 'is-searching', 'is-error');
  if (nextState === 'connected') sessionState.classList.add('is-connected');
  if (nextState === 'searching' || nextState === 'connecting') sessionState.classList.add('is-searching');
  if (nextState === 'error') sessionState.classList.add('is-error');
  sessionStateText.textContent = message;
}

function setWaitingState(message = 'در حال پیدا کردن یک نفر...') {
  clearMessages();
  setTextChatEnabled(false, 'بعد از اتصال فعال می‌شود');
  setSessionState('searching', 'در حال جست‌وجو');
  statusTitle.textContent = message;
  statusDetail.textContent = 'به محض پیدا شدن یک نفر، اتاق برایتان باز می‌شود.';
  remotePlaceholderTitle.textContent = 'در حال پیدا کردن یک نفر...';
  remotePlaceholderText.textContent = 'چند لحظه صبر کن، داریم اتصالت را جور می‌کنیم.';
  peerName.textContent = 'در انتظار...';
  sidebarTitle.innerHTML = 'آماده‌ای برای<br /><em>یک گفت‌وگوی تازه؟</em>';
  sidebarDescription.textContent = 'یک نفر آنلاین دیگر همین حالا منتظر یک گفت‌وگوی کوتاه است.';
  connectionChipText.textContent = 'در صف جست‌وجو';
  remoteCard.classList.remove('has-video');
}

function setConnectingState(name) {
  setTextChatEnabled(true, 'اتصال برقرار شد؛ پیام بفرست');
  setSessionState('connecting', 'در حال اتصال');
  statusTitle.textContent = `در حال اتصال به ${name}`;
  statusDetail.textContent = 'دوربین‌ها در حال دست دادن هستند...';
  remotePlaceholderTitle.textContent = `${name} پیدا شد`;
  remotePlaceholderText.textContent = 'در حال برقراری ارتباط تصویری امن...';
  peerName.textContent = name;
  sidebarTitle.innerHTML = 'تقریباً<br /><em>وصل شدی.</em>';
  sidebarDescription.textContent = `چند ثانیه تا شروع گفت‌وگو با ${name} باقی مانده.`;
  connectionChipText.textContent = 'در حال برقراری WebRTC';
}

function setConnectedState(name) {
  setTextChatEnabled(true, 'آنلاین و آماده‌ی گفتگو');
  setSessionState('connected', 'متصل شدی');
  statusTitle.textContent = `در حال گفت‌وگو با ${name}`;
  statusDetail.textContent = 'هر وقت خواستی می‌توانی نفر بعدی را پیدا کنی.';
  sidebarTitle.innerHTML = 'یک گفت‌وگوی<br /><em>خوب داشته باش.</em>';
  sidebarDescription.textContent = 'این اتصال مستقیم و رمزگذاری‌شده است؛ ویدیو جایی ذخیره نمی‌شود.';
  connectionChipText.textContent = 'اتصال مستقیم WebRTC';
}

function setErrorState(message) {
  setSessionState('error', 'نیاز به توجه');
  statusTitle.textContent = 'اتصال برقرار نشد';
  statusDetail.textContent = message;
  remotePlaceholderTitle.textContent = 'یک مشکل کوچک پیش آمد';
  remotePlaceholderText.textContent = message;
  connectionChipText.textContent = 'اتصال نیاز به اجازه دارد';
}

function openSocket() {
  if (socket && socket.readyState === WebSocket.OPEN) return Promise.resolve(socket);
  if (socketPromise) return socketPromise;

  socketPromise = new Promise((resolve, reject) => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const nextSocket = new WebSocket(url);
    let settled = false;

    nextSocket.addEventListener('open', () => {
      socket = nextSocket;
      settled = true;
      socketPromise = null;
      resolve(nextSocket);
    });

    nextSocket.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      handleServerMessage(message);
    });

    nextSocket.addEventListener('error', () => {
      if (!settled) {
        settled = true;
        socketPromise = null;
        reject(new Error('WebSocket unavailable'));
      }
      setErrorState('ارتباط با سرور برقرار نشد. دوباره تلاش کن.');
    });

    nextSocket.addEventListener('close', () => {
      if (socket === nextSocket) socket = null;
      socketPromise = null;
      if (state !== 'idle') setErrorState('ارتباط با سرور قطع شد.');
    });
  });

  return socketPromise;
}

function send(message) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

async function startLocalMedia() {
  if (localStream) return localStream;
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('مرورگر شما به دوربین و میکروفون دسترسی ندارد.');
  }
  localStream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  localVideo.srcObject = localStream;
  localCard.classList.add('has-video');
  localCard.classList.remove('no-camera');
  return localStream;
}

function createPeerConnection() {
  if (peerConnection) peerConnection.close();
  peerConnection = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });

  if (localStream) localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));

  peerConnection.onicecandidate = ({ candidate }) => {
    if (candidate) send({ type: 'signal', data: { candidate } });
  };

  peerConnection.ontrack = ({ streams }) => {
    const [stream] = streams;
    if (!stream) return;
    remoteVideo.srcObject = stream;
    remoteCard.classList.add('has-video');
    setConnectedState(currentPeerName || 'طرف مقابل');
  };

  peerConnection.onconnectionstatechange = () => {
    const connectionState = peerConnection?.connectionState;
    if (connectionState === 'connected') setConnectedState(currentPeerName || 'طرف مقابل');
    if (connectionState === 'failed') setErrorState('اتصال تصویری پایدار نماند؛ نفر بعدی را امتحان کن.');
  };

  return peerConnection;
}

async function makeOffer() {
  if (!peerConnection) return;
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  send({ type: 'signal', data: { description: peerConnection.localDescription } });
}

async function handleSignal(data) {
  try {
    if (!peerConnection) createPeerConnection();
    if (data.description) {
      await peerConnection.setRemoteDescription(data.description);
      if (data.description.type === 'offer') {
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        send({ type: 'signal', data: { description: peerConnection.localDescription } });
      }
    }
    if (data.candidate) await peerConnection.addIceCandidate(data.candidate);
  } catch (error) {
    console.error('WebRTC signaling error', error);
    setErrorState('ارتباط تصویری کامل نشد؛ نفر بعدی را امتحان کن.');
  }
}

async function handleMatched(message) {
  currentPeerName = message.peerName || 'طرف مقابل';
  clearMessages();
  appendSystemMessage(`به ${currentPeerName} وصل شدی؛ می‌توانی پیام بفرستی.`);
  setConnectingState(currentPeerName);
  try {
    await startLocalMedia();
    createPeerConnection();
    if (message.initiator) await makeOffer();
  } catch (error) {
    console.error(error);
    setErrorState('برای چت تصویری باید اجازه‌ی دوربین و میکروفون را فعال کنی.');
    showToast('برای ادامه، اجازه‌ی دوربین و میکروفون را فعال کن.');
  }
}

function handleServerMessage(message) {
  switch (message.type) {
    case 'ready':
      break;
    case 'searching':
      setWaitingState('در حال پیدا کردن نفر بعدی');
      break;
    case 'matched':
      handleMatched(message);
      break;
    case 'signal':
      handleSignal(message.data);
      break;
    case 'chat':
      appendMessage(message.text, message.name, false);
      break;
    case 'peer-left':
      resetPeer(false);
      setWaitingState('طرف مقابل رفت؛ دوباره می‌گردیم');
      appendSystemMessage('طرف مقابل رفت؛ در حال پیدا کردن کاربر جدید هستیم.');
      showToast('طرف مقابل از چت خارج شد؛ یک نفر تازه پیدا می‌کنیم.');
      break;
    case 'error':
      setErrorState(message.message || 'یک خطای ناشناخته رخ داد.');
      showToast(message.message || 'یک خطای ناشناخته رخ داد.');
      break;
    default:
      break;
  }
}

function resetPeer(stopLocal = false) {
  if (peerConnection) {
    peerConnection.ontrack = null;
    peerConnection.onicecandidate = null;
    peerConnection.close();
    peerConnection = null;
  }
  remoteVideo.srcObject = null;
  remoteCard.classList.remove('has-video');
  currentPeerName = '';
  if (stopLocal && localStream) {
    localStream.getTracks().forEach((track) => track.stop());
    localStream = null;
    localVideo.srcObject = null;
    localCard.classList.remove('has-video');
    localCard.classList.add('no-camera');
  }
}

function updateNameCount() {
  nameCount.textContent = `${nameInput.value.length.toLocaleString('fa-IR')} / ۲۴`;
}

function updateTrackButton(button, trackType, enabled) {
  const isMic = trackType === 'audio';
  button.classList.toggle('is-off', !enabled);
  button.setAttribute('aria-pressed', String(enabled));
  const icon = button.querySelector('.control-icon');
  const label = button.querySelector('span:last-child');
  if (isMic) {
    icon.textContent = enabled ? icons.micOn : icons.micOff;
    label.textContent = enabled ? 'میکروفون' : 'بی‌صدا';
  } else {
    icon.textContent = enabled ? icons.cameraOn : icons.cameraOff;
    label.textContent = enabled ? 'دوربین' : 'بدون تصویر';
    localCard.classList.toggle('no-camera', !enabled);
  }
}

async function enterChat(event) {
  event.preventDefault();
  const value = nameInput.value.trim().replace(/\s+/g, ' ');
  if (value.length < 2) {
    showToast('حداقل دو حرف برای نام نمایشی لازم است.');
    nameInput.focus();
    return;
  }
  displayName = value;
  localName.textContent = displayName;
  landingScreen.classList.add('is-hidden');
  chatScreen.classList.remove('is-hidden');
  setWaitingState();
  try {
    // دوربین قبل از صف فعال می‌شود تا کاربر وارد صفحه‌ی خالی نشود و پیش‌نمایش خودش را ببیند.
    await startLocalMedia();
    await openSocket();
    send({ type: 'join', name: displayName });
  } catch {
    if (!localStream) showToast('برای چت تصویری، اجازه‌ی دوربین و میکروفون را فعال کن.');
    try {
      await openSocket();
      send({ type: 'join', name: displayName });
    } catch {
      setErrorState('ارتباط با سرور برقرار نشد. صفحه را تازه‌سازی کن.');
    }
  }
}

function findNext() {
  resetPeer(false);
  setWaitingState('در حال پیدا کردن یک نفر دیگر');
  send({ type: 'next' });
}

function sendChatMessage(event) {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;
  if (!currentPeerName || !socket || socket.readyState !== WebSocket.OPEN) {
    showToast('اول باید به یک کاربر آنلاین وصل شوی.');
    return;
  }
  send({ type: 'chat', text });
  appendMessage(text, displayName, true);
  messageInput.value = '';
  messageInput.focus();
}

function endSession() {
  send({ type: 'leave' });
  if (socket) socket.close();
  resetPeer(true);
  displayName = '';
  chatScreen.classList.add('is-hidden');
  landingScreen.classList.remove('is-hidden');
  nameInput.value = '';
  updateNameCount();
  setSessionState('idle', 'در حال آماده‌سازی');
}

joinForm.addEventListener('submit', enterChat);
nameInput.addEventListener('input', updateNameCount);
nextButton.addEventListener('click', findNext);
messageForm.addEventListener('submit', sendChatMessage);
exitButton.addEventListener('click', endSession);
hangupButton.addEventListener('click', endSession);

micButton.addEventListener('click', () => {
  const track = localStream?.getAudioTracks()[0];
  if (!track) return showToast('هنوز به دوربین و میکروفون وصل نشده‌ای.');
  track.enabled = !track.enabled;
  updateTrackButton(micButton, 'audio', track.enabled);
});

cameraButton.addEventListener('click', () => {
  const track = localStream?.getVideoTracks()[0];
  if (!track) return showToast('هنوز به دوربین وصل نشده‌ای.');
  track.enabled = !track.enabled;
  updateTrackButton(cameraButton, 'video', track.enabled);
});

window.addEventListener('beforeunload', () => {
  send({ type: 'leave' });
  if (localStream) localStream.getTracks().forEach((track) => track.stop());
});

updateNameCount();
localCard.classList.add('no-camera');
