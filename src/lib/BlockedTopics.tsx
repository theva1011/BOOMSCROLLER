import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Topics the user can pick. The AI decides which posts belong to each one,
// so these are just plain names. Add a new name here to add a new topic.
export const TOPIC_LIST: string[] = ['Sponsored', 'Politics', 'Cricket', 'Gossip'];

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
        if (value) {
          const saved: string[] = JSON.parse(value);
          // ignore topics from older versions that no longer exist
          setBlockedState(saved.filter(t => TOPIC_LIST.includes(t)));
        }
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