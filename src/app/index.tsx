import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  WebView as RNWebView,
  WebViewMessageEvent,
  WebViewProps,
} from 'react-native-webview';
import { useBlockedTopics } from '@/lib/BlockedTopics';

// Workaround for a type mismatch between react-native-webview and the React types
const WebView = RNWebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<any> }
>;

// Your computer's address while developing
const SERVER_URL = 'http://172.20.10.2:3000';

const hidingScript = String.raw`
(function () {
  if (window.__bsInstalled) return;
  window.__bsInstalled = true;
  window.__bsAI = !!window.__bsAI;

  function hashText(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return 't' + (h >>> 0).toString(36);
  }

  // Use the post/reel id from its link; fall back to a hash of its text (e.g. ads)
  function postId(post) {
    const a = post.querySelector('a[href*="/reel/"], a[href*="/p/"]');
    if (a) {
      const m = (a.getAttribute('href') || '').match(/\/(?:reel|p)\/([^/?]+)/);
      if (m) return m[1];
    }
    return hashText((post.innerText || '').slice(0, 300));
  }

  function scan() {
    if (!window.__bsAI) return;
    if (window.location.pathname !== '/') return;

    document.querySelectorAll('article:not([data-bs-checked])').forEach(post => {
      const text = (post.innerText || '').trim();
      if (text.length < 5) return; // content not loaded yet, check again later
      post.setAttribute('data-bs-checked', '1');

      const id = postId(post);
      post.setAttribute('data-bs-id', id);
      post.style.filter = 'blur(24px)'; // blurred until the AI decides

      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'classify',
        id: id,
        text: text.slice(0, 600)
      }));

      // safety net: never leave a post blurred forever
      setTimeout(function () {
        if (post.style.display !== 'none') post.style.filter = '';
      }, 30000);
    });
  }

  // Called by the app with the AI's decision
  window.__bsVerdict = function (blockIds, allIds) {
    allIds.forEach(id => {
      document.querySelectorAll('[data-bs-id="' + id + '"]').forEach(el => {
        if (blockIds.includes(id)) el.style.display = 'none';
        else el.style.filter = '';
      });
    });
  };

  // Called by the app when the user changes topics
  window.__bsUpdate = function (ai) {
    window.__bsAI = !!ai;
    document.querySelectorAll('[data-bs-checked]').forEach(p => {
      p.removeAttribute('data-bs-checked');
      p.removeAttribute('data-bs-id');
      p.style.display = '';
      p.style.filter = '';
    });
    scan();
  };

  let timer = null;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scan, 150);
  }).observe(document.body, { childList: true, subtree: true });

  scan();
})();
true;
`;

export default function HomeScreen() {
  const webRef = useRef<any>(null);
  const { blocked, loaded } = useBlockedTopics();

  const aiOn = blocked.length > 0;
  const blockedKey = blocked.join('|');

  // Always-current copy of the topics for use inside async callbacks
  const topicsRef = useRef<string[]>([]);
  topicsRef.current = blocked;

  const generation = useRef(0); // bumps whenever topics change
  const cache = useRef(new Map<string, boolean>()); // post id -> blocked?
  const queue = useRef<{ id: string; text: string }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function sendVerdict(ids: string[]) {
    const block = ids.filter(id => cache.current.get(id));
    webRef.current?.injectJavaScript(
      `window.__bsVerdict && window.__bsVerdict(${JSON.stringify(block)}, ${JSON.stringify(ids)}); true;`
    );
  }

  async function flush() {
    timer.current = null;
    const items = queue.current.splice(0, 20);
    if (queue.current.length) timer.current = setTimeout(flush, 1500);
    if (!items.length) return;

    const gen = generation.current;
    const controller = new AbortController();
    const abort = setTimeout(() => controller.abort(), 45000);

    try {
      console.log('sending', items.length, 'posts to', SERVER_URL);
      const res = await fetch(`${SERVER_URL}/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topics: topicsRef.current, items }),
        signal: controller.signal,
      });
      const data = await res.json();
      const block: string[] = data.block ?? [];
      const failed: string[] = data.failed ?? [];
      if (gen === generation.current) {
        items.forEach(i => {
          if (!failed.includes(i.id)) cache.current.set(i.id, block.includes(i.id));
        });
      }
    } catch (err) {
      console.log('classify request failed:', String(err));
    } finally {
      clearTimeout(abort);
    }

    // If topics changed meanwhile, the page was reset and will re-send these
    if (gen === generation.current) sendVerdict(items.map(i => i.id));
  }

  function onMessage(e: WebViewMessageEvent) {
    let msg: any;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg?.type !== 'classify' || !msg.id) return;
    console.log('post received from page:', msg.id);

    if (cache.current.has(msg.id)) {
      sendVerdict([msg.id]); // already judged, no API call needed
      return;
    }
    if (queue.current.some(q => q.id === msg.id)) return;

    queue.current.push({ id: msg.id, text: String(msg.text ?? '') });
    if (!timer.current) timer.current = setTimeout(flush, 1500);
  }

  // Topics changed: old verdicts are no longer valid, so start fresh
  useEffect(() => {
    generation.current += 1;
    cache.current.clear();
    queue.current = [];
    webRef.current?.injectJavaScript(
      `window.__bsUpdate && window.__bsUpdate(${aiOn}); true;`
    );
  }, [blockedKey, aiOn]);

  if (!loaded) return null;

  return (
    <SafeAreaView style={styles.container}>
      <WebView
        ref={webRef}
        source={{ uri: 'https://www.instagram.com' }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        onMessage={onMessage}
        injectedJavaScriptBeforeContentLoaded={`window.__bsAI = ${aiOn}; true;`}
        injectedJavaScript={hidingScript}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  webview: { flex: 1 },
});