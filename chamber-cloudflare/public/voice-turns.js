class VoiceTurns {
  constructor(send, status, transcript, fetchTts) {
    this.send = send;
    this.status = status;
    this.transcript = transcript;
    this.fetchTts = fetchTts;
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
    const clip = demoAudio(reply);
    const audio = this.audio;
    let cancelled = false;
    let sentence;
    let ttsUrl;
    const controller = new AbortController();
    const engine = window.speechSynthesis;
    this.status('এজেন্ট বলছে…', 'speaking');
    const clearAudioHandlers = () => {
      cancelled = true;
      this.cancelAudio = undefined;
      audio.onended = audio.onerror = null;
      if (ttsUrl) {
        URL.revokeObjectURL(ttsUrl);
        ttsUrl = undefined;
      }
    };
    this.cancelAudio = () => {
      controller.abort();
      clearAudioHandlers();
      audio.pause();
      if (sentence) engine?.cancel();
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
    const playFallback = () => {
      if (cancelled) return;
      const voice = clip === 'confirm'
        ? engine?.getVoices().find(({lang}) => lang.toLowerCase().startsWith('bn'))
        : null;
      if (voice) {
        this.status('সঠিক তথ্য ডিভাইসের বাংলা কণ্ঠে পড়া হচ্ছে…', 'device');
        sentence = new SpeechSynthesisUtterance(reply.message);
        sentence.voice = voice;
        sentence.lang = voice.lang;
        sentence.rate = 0.93;
        sentence.onend = finish;
        sentence.onerror = playFile;
        engine.speak(sentence);
      } else playFile();
    };
    if (this.fetchTts && reply.message) {
      this.fetchTts(reply.message, controller.signal).then((url) => {
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (!url) {
          playFallback();
          return;
        }
        ttsUrl = url;
        audio.onended = finish;
        audio.onerror = playFallback;
        audio.src = ttsUrl;
        audio.play().catch(fail);
      }).catch(() => {
        if (!cancelled) playFallback();
      });
    } else playFallback();
  }

  listen() {
    if (this.cancelListening) {
      this.stopAndSend?.();
      return;
    }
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
    let latestText = '';
    let timer;
    let closed = false;
    let listening = false;
    let retried = false;
    this.cancelListening = () => {
      closed = true;
      clearTimeout(timer);
      this.cancelListening = undefined;
      this.stopAndSend = undefined;
      if (listening) {
        listening = false;
        try { recognition.abort(); } catch {}
      }
    };
    const commitSpeech = () => {
      const text = (finalText.trim() || latestText.trim());
      this.cancelListening?.();
      if (text) {
        this.send(text);
      } else {
        this.autoListen = false;
        this.status('বলতে প্রস্তুত হলে আবার “মাইক্রোফোনে বলুন” চাপুন।', 'ready');
      }
    };
    this.stopAndSend = commitSpeech;
    const waitForPause = (delay) => {
      clearTimeout(timer);
      timer = setTimeout(commitSpeech, delay);
    };
    recognition.onresult = ({results}) => {
      if (closed) return;
      clearTimeout(timer);
      const parts = Array.from(results);
      finalText = parts.filter((result) => result.isFinal).map((result) => result[0].transcript).join(' ');
      latestText = parts.map((result) => result[0].transcript).join(' ').trim();
      this.transcript(latestText);
      if (latestText) {
        const allFinal = parts.every((result) => result.isFinal);
        waitForPause(allFinal ? 950 : 1600);
      }
    };
    recognition.onspeechstart = () => clearTimeout(timer);
    const fallback = (text) => {
      this.cancelListening?.();
      this.autoListen = false;
      this.status(text, 'ready');
    };
    recognition.onerror = ({error}) => {
      if (closed || error === 'no-speech' || error === 'aborted') return;
      listening = false;
      if (error === 'not-allowed' || error === 'service-not-allowed') {
        fallback('মাইক্রোফোনের অনুমতি দেওয়া হয়নি। ব্রাউজার থেকে মাইক্রোফোন Allow করুন।');
      } else if (error === 'audio-capture') {
        fallback('মাইক্রোফোন ডিভাইস পাওয়া যায়নি। নিচে লিখে উত্তর দিন।');
      } else if (error === 'network') {
        fallback('ইন্টারনেট সমস্যায় মাইক্রোফোন কাজ করছে না। নিচে লিখে উত্তর দিন।');
      } else {
        fallback('মাইক্রোফোনে কথা ধরা যায়নি। আবার চেষ্টা করুন বা লিখে বলুন।');
      }
    };
    recognition.onend = () => {
      if (closed) return;
      listening = false;
      if (finalText.trim() || latestText.trim()) {
        commitSpeech();
      } else if (!retried) {
        retried = true;
        start();
      } else {
        this.cancelListening?.();
        this.status('বলতে প্রস্তুত হলে আবার “মাইক্রোফোনে বলুন” চাপুন।', 'ready');
      }
    };
    const start = () => {
      try {
        recognition.start();
        listening = true;
      } catch {
        listening = false;
        fallback('মাইক্রোফোন চালু করা যায়নি। লিখে উত্তর দিন।');
      }
    };
    this.autoListen = true;
    this.status('শুনছি… কথা বলুন, শেষ হলে ১.৫ সেকেন্ড থামুন বা বাটনে চাপুন।', 'listening');
    start();
  }
}
