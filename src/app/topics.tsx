import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TOPICS, useBlockedTopics } from '@/lib/BlockedTopics';

export default function TopicsScreen() {
  const { blocked, setBlocked } = useBlockedTopics();

  const toggle = (topic: string) =>
    setBlocked(
      blocked.includes(topic)
        ? blocked.filter(t => t !== topic)
        : [...blocked, topic]
    );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.list}>
        <Text style={styles.title}>Topics to block</Text>
        {Object.keys(TOPICS).map(topic => {
          const isBlocked = blocked.includes(topic);
          return (
            <Pressable
              key={topic}
              onPress={() => toggle(topic)}
              style={[styles.chip, isBlocked && styles.chipOn]}
            >
              <Text style={styles.chipText}>
                {isBlocked ? '🚫 ' : ''}
                {topic}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  list: { padding: 16, gap: 12 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 8 },
  chip: { padding: 14, borderRadius: 12, backgroundColor: '#222' },
  chipOn: { backgroundColor: '#8b1a1a' },
  chipText: { color: '#fff', fontSize: 16 },
});