import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  WebView as RNWebView,
  WebViewMessageEvent,
  WebViewProps,
} from 'react-native-webview';
import { TOPICS, useBlockedTopics } from '@/lib/BlockedTopics';

// Workaround for a type mismatch between react-native-webview and the React types
const WebView = RNWebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<any> }
>;

// Your computer's address while developing
const SERVER_URL = 'http://172.20.10.3:3000';

const hidingScript = String.raw`
(function () {
  if (window.__bsInstalled) return;
  window.__bsInstalled = true;
  window.__bsKeywords = window.__bsKeywords || [];
  window.__bsAI = !!window.__bsAI;

  let regex = null;
  let hideReels = false;

  function rebuild() {
    const words = window.__bsKeywords;
    hideReels = words.includes('__reels__');
    const plain = words
      .filter(w => w !== '__reels__')
      .map(w => w.replace(/[.*+?^()|[\]\\{}$]/g, '\\$&'));
    regex = plain.length
      ? new RegExp('(^|\\W)(' + plain.join('|') + ')(\\W|$)', 'i')
      : null;
  }

  function postId(post) {
    const a = post.querySelector('a[href*="/reel/"]');
    if (!a) return null;
    const m = (a.getAttribute('href') || '').match(/\/reel\/([^/?]+)/);
    return m ? m[1] : null;
  }

  function shouldHide(post) {
    if (regex && regex.test(post.innerText || '')) return true;
    if (hideReels && post.querySelector('a[href*="/reel/"]')) return true;
    return false;
  }

  function scan() {
    if (window.location.pathname !== '/') return;
    document.querySelectorAll('article:not([data-bs-checked])').forEach(post => {
      post.setAttribute('data-bs-checked', '1');

      if (shouldHide(post)) {
        post.style.display = 'none';
        return;
      }

      // AI check for reels: blur until the verdict arrives
      if (window.__bsAI) {
        const id = postId(post);
        if (id) {
          post.setAttribute('data-bs-id', id);
          post.style.filter = 'blur(24px)';
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'classify',
            id: id,
            text: (post.innerText || '').slice(0, 600)
          }));
        }
      }
    });
  }

  // Called by the app with the AI's decision
  window.__bsVerdict = function (blockIds, allIds) {
    allIds.forEach(id => {
      const el = document.querySelector('[data-bs-id="' + id + '"]');
      if (!el) return;
      if (blockIds.includes(id)) el.style.display = 'none';
      else el.style.filter = '';
    });
  };

  // Called by the app when the user changes topics
  window.__bsUpdate = function (words, ai) {
    window.__bsKeywords = words;
    window.__bsAI = !!ai;
    rebuild();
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

  rebuild();
  scan();
})();
true;
`;

export default function HomeScreen() {
  const webRef = useRef<any>(null);
  const { blocked, loaded } = useBlockedTopics();

  const keywords = useMemo(
    () => blocked.flatMap(topic => TOPICS[topic] ?? []),
    [blocked]
  );

  // Topics the AI judges (the plain "Reels" switch is handled by keywords)
  const aiTopics = useMemo(() => blocked.filter(t => t !== 'Reels'), [blocked]);
  const aiOn = aiTopics.length > 0;

  const aiTopicsRef = useRef<string[]>([]);
  aiTopicsRef.current = aiTopics;

  const cache = useRef(new Map<string, boolean>()); // reel id -> blocked?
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
    const items = queue.current.splice(0, 10);
    if (queue.current.length) timer.current = setTimeout(flush, 400);
    if (!items.length) return;

    try {
      const res = await fetch(`${SERVER_URL}/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topics: aiTopicsRef.current, items }),
      });
      const data = await res.json();
      const block: string[] = data.block ?? [];
      items.forEach(i => cache.current.set(i.id, block.includes(i.id)));
    } catch {
      // Network/server problem: show the reels, and don't cache so we retry later
    }
    sendVerdict(items.map(i => i.id));
  }

  function onMessage(e: WebViewMessageEvent) {
    let msg: any;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg?.type !== 'classify' || !msg.id) return;

    if (cache.current.has(msg.id)) {
      sendVerdict([msg.id]); // already judged, no API call needed
      return;
    }
    if (queue.current.some(q => q.id === msg.id)) return;

    queue.current.push({ id: msg.id, text: String(msg.text ?? '') });
    if (!timer.current) timer.current = setTimeout(flush, 400);
  }

  // Topics changed: old verdicts are no longer valid, so start fresh
  useEffect(() => {
    cache.current.clear();
    queue.current = [];
    webRef.current?.injectJavaScript(
      `window.__bsUpdate && window.__bsUpdate(${JSON.stringify(keywords)}, ${aiOn}); true;`
    );
  }, [keywords, aiOn]);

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
        injectedJavaScriptBeforeContentLoaded={`window.__bsKeywords = ${JSON.stringify(keywords)}; window.__bsAI = ${aiOn}; true;`}
        injectedJavaScript={hidingScript}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  webview: { flex: 1 },
});