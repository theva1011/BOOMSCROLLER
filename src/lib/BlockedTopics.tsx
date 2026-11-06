import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Topics the user can pick, and the words that hide a post.
// '__reels__' is a special flag that hides reels by their link.
export const TOPICS: Record<string, string[]> = {
  Sponsored: ['sponsored', 'paid partnership'],
  Reels: ['__reels__'],
  Politics: ['politics', 'election', 'campaign'],
  Cricket: ['cricket', 'ipl', 't20'],
  Gossip: ['gossip', 'drama', 'exposed'],
};

const KEY = 'blockedTopics';

type BlockedTopicsContextType = {
  blocked: string[];
  setBlocked: (topics: string[]) => void;
  loaded: boolean;
};

const BlockedTopicsContext = createContext<BlockedTopicsContextType>({
  blocked: [],
  setBlocked: () => {},
  loaded: false,
});

export function BlockedTopicsProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlockedState] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Load saved topics once when the app starts
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(value => {
        if (value) setBlockedState(JSON.parse(value));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const setBlocked = (topics: string[]) => {
    setBlockedState(topics);
    AsyncStorage.setItem(KEY, JSON.stringify(topics)).catch(() => {});
  };

  return (
    <BlockedTopicsContext.Provider value={{ blocked, setBlocked, loaded }}>
      {children}
    </BlockedTopicsContext.Provider>
  );
}

export const useBlockedTopics = () => useContext(BlockedTopicsContext);