import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView as RNWebView, WebViewProps } from 'react-native-webview';

// Workaround for a type mismatch between react-native-webview and the React types
const WebView = RNWebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<any> }
>;

import { TOPICS, useBlockedTopics } from '@/lib/BlockedTopics';

// Static script: reads window.__bsKeywords, which the app fills in.
const hidingScript = String.raw`
(function () {
  if (window.__bsInstalled) return;
  window.__bsInstalled = true;
  window.__bsKeywords = window.__bsKeywords || [];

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

  function shouldHide(post) {
    if (regex && regex.test(post.innerText || '')) return true;
    if (hideReels && post.querySelector('a[href*="/reel/"]')) return true;
    return false;
  }

  function scan() {
    if (window.location.pathname !== '/') return;
    document.querySelectorAll('article:not([data-bs-checked])').forEach(post => {
      post.setAttribute('data-bs-checked', '1');
      if (shouldHide(post)) post.style.display = 'none';
    });
  }

  // Called by the app when the user changes topics
  window.__bsUpdate = function (words) {
    window.__bsKeywords = words;
    rebuild();
    document.querySelectorAll('[data-bs-checked]').forEach(p => {
      p.removeAttribute('data-bs-checked');
      p.style.display = '';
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

  // Turn topic names into one flat list of keywords
  const keywords = useMemo(
    () => blocked.flatMap(topic => TOPICS[topic] ?? []),
    [blocked]
  );

  // Push changes into the page that's already open
  useEffect(() => {
    webRef.current?.injectJavaScript(
      `window.__bsUpdate && window.__bsUpdate(${JSON.stringify(keywords)}); true;`
    );
  }, [keywords]);

  // Wait until saved topics are loaded so the first page load has them
  if (!loaded) return null;

  return (
    <SafeAreaView style={styles.container}>
      <WebView
        ref={webRef}
        source={{ uri: 'https://www.instagram.com' }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        injectedJavaScriptBeforeContentLoaded={`window.__bsKeywords = ${JSON.stringify(keywords)}; true;`}
        injectedJavaScript={hidingScript}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  webview: { flex: 1 },
});