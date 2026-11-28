class VoiceTurns {
  constructor(send, status, transcript) {
    this.send = send;
    this.status = status;
    this.transcript = transcript;
    this.audio = new Audio();
    this.autoListen = false;
  }

  stop() {
    this.cancelAudio?.();
    this.cancelListening?.();
  }

  close() {
    this.autoListen = false;
    this.stop();
  }

  speak(reply, active) {
    this.stop();
    this.status('এজেন্ট বলছে…', 'speaking');
    const clip = demoAudio(reply);
    const audio = this.audio;
    let cancelled = false;
    let sentence;
    const engine = window.speechSynthesis;
    const voice = clip === 'confirm'
      ? engine?.getVoices().find(({lang}) => lang.toLowerCase().startsWith('bn'))
      : null;
    const clearAudioHandlers = () => {
      cancelled = true;
      this.cancelAudio = undefined;
      audio.onended = audio.onerror = null;
    };
    this.cancelAudio = () => {
      clearAudioHandlers();
      audio.pause();
      if (sentence) engine.cancel();
    };
    const finish = () => {
      if (cancelled) return;
      clearAudioHandlers();
      if (!active) this.status('');
      else if (this.autoListen) this.listen();
      else this.status('এবার আপনার পালা। সময় নিয়ে বলুন বা লিখুন।', 'ready');
    };
    const fail = () => {
      if (cancelled) return;
      finish();
      if (!this.cancelListening) this.status('অডিও আবার শুনতে “এজেন্টের কথা শুনুন” চাপুন।', 'ready');
    };
    const playFile = () => {
      if (cancelled) return;
      audio.onended = finish;
      audio.onerror = fail;
      audio.src = '/voice/' + clip + '.mp3?v=4';
      audio.play().catch(fail);
    };
    if (voice) {
      sentence = new SpeechSynthesisUtterance(reply.message);
      sentence.voice = voice;
      sentence.lang = voice.lang;
      sentence.rate = 0.93;
      sentence.onend = finish;
      sentence.onerror = playFile;
      engine.speak(sentence);
    } else playFile();
  }

  listen() {
    if (this.cancelListening) return;
    this.stop();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      this.autoListen = false;
      this.status('এই ব্রাউজারে কথার ইনপুট নেই। নিচে লিখে উত্তর দিন।', 'ready');
      return;
    }
    const recognition = new Recognition();
    recognition.lang = 'bn-BD';
    recognition.continuous = true;
    recognition.interimResults = true;
    let finalText = '';
    let timer;
    let closed = false;
    let listening = true;
    let retried = false;
    this.cancelListening = () => {
      closed = true;
      clearTimeout(timer);
      this.cancelListening = undefined;
      if (listening) recognition.abort();
    };
    const waitForPause = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const text = finalText.trim();
        this.cancelListening?.();
        if (text) this.send(text);
      }, 1450);
    };
    recognition.onresult = ({results}) => {
      if (closed) return;
      clearTimeout(timer);
      const parts = Array.from(results);
      finalText = parts.filter((result) => result.isFinal).map((result) => result[0].transcript).join(' ');
      this.transcript(parts.map((result) => result[0].transcript).join(' ').trim());
      if (finalText && parts.every((result) => result.isFinal)) waitForPause();
    };
    recognition.onspeechstart = () => clearTimeout(timer);
    const fallback = (text) => {
      this.cancelListening?.();
      this.autoListen = false;
      this.status(text, 'ready');
    };
    recognition.onerror = ({error}) => {
      if (closed || error === 'no-speech') return;
      listening = false;
      fallback('মাইক্রোফোনে কথা ধরা যায়নি। আবার চেষ্টা করুন বা লিখে বলুন।');
    };
    recognition.onend = () => {
      if (closed) return;
      listening = false;
      if (finalText) waitForPause();
      else if (!retried) {
        retried = true;
        start();
      } else {
        this.cancelListening?.();
        this.status('বলতে প্রস্তুত হলে আবার “মাইক্রোফোনে বলুন” চাপুন।', 'ready');
      }
    };
    function start() {
      try {
        recognition.start();
        listening = true;
      } catch {
        listening = false;
        fallback('মাইক্রোফোন চালু করা যায়নি। লিখে উত্তর দিন।');
      }
    }
    this.autoListen = true;
    this.status('শুনছি… সময় নিয়ে কথা শেষ করুন।', 'listening');
    start();
  }
}
