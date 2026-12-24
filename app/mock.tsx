import { useRef, useState } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import MockDrill from '../components/mock/MockDrill';
import MockIntro from '../components/mock/MockIntro';
import MockPaper from '../components/mock/MockPaper';
import MockResult from '../components/mock/MockResult';
import { C } from '../components/mock/parts';
import { getLang, useStrings } from '../utils/i18n';
import {
  answerLog,
  byType,
  gradeMock,
  isMockLevel,
  loadMockState,
  MOCK_MINUTES,
  saveMockResult,
  startMock,
  type MockQuestion,
  type MockResultData,
} from '../utils/mockExam';
import { recordMockExam } from '../utils/progress';
import { logEvent, newId } from '../utils/telemetry';

type View =
  | { name: 'intro' }
  | { name: 'paper'; examId: string; test: MockQuestion[]; startedAt: number }
  | { name: 'result'; result: MockResultData }
  | { name: 'drill'; result: MockResultData };

/** JLPT vocabulary mock exam (1.8.6): intro → paper → result → drill. */
export default function MockScreen() {
  const router = useRouter();
  const s = useStrings();
  const lang = getLang();
  const params = useLocalSearchParams<{ level?: string; from?: string }>();
  const level = isMockLevel(params.level) ? params.level : 'N5';
  const [view, setView] = useState<View>({ name: 'intro' });
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);

  // Opened from the home screen or a result page; without history (deep link) go home.
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const home = () => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  };

  const start = async (from: string) => {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    try {
      const [test, state] = await Promise.all([startMock(level), loadMockState()]);
      logEvent('mock_start', { level, nth: (state.done[level]?.count ?? 0) + 1, from });
      setView({ name: 'paper', examId: newId(), test, startedAt: Date.now() });
    } finally {
      starting.current = false;
      setBusy(false);
    }
  };

  const finish = (v: Extract<View, { name: 'paper' }>, picks: (number | null)[]) => {
    const result = gradeMock(v.examId, level, v.test, picks);
    setView({ name: 'result', result });
    saveMockResult(result);
    recordMockExam(result.answers.filter((a) => !a.ok).map((a) => a.q.item.word.id));
    logEvent('mock_finish', {
      level,
      score: result.score,
      ...Object.fromEntries(byType(result).map((t) => [t.key, `${t.ok}/${t.n}`])),
      secs: Math.min(MOCK_MINUTES * 60, Math.round((Date.now() - v.startedAt) / 1000)),
      answers: answerLog(result),
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {view.name === 'intro' && (
        <MockIntro level={level} s={s} busy={busy} onStart={() => start(params.from ?? 'home')} onClose={close} />
      )}
      {view.name === 'paper' && (
        <MockPaper
          key={view.examId}
          test={view.test}
          endAt={view.startedAt + MOCK_MINUTES * 60 * 1000}
          s={s}
          onFinish={(picks) => finish(view, picks)}
          onQuit={(at, answered) => {
            logEvent('mock_quit', { level, at, answered });
            close();
          }}
        />
      )}
      {view.name === 'result' && (
        <MockResult
          result={view.result}
          lang={lang}
          s={s}
          busy={busy}
          onDrill={() => {
            logEvent('mock_drill', { level, step: 'start', count: view.result.answers.filter((a) => !a.ok).length });
            setView({ name: 'drill', result: view.result });
          }}
          onAgain={() => start('result')}
          onHome={home}
        />
      )}
      {view.name === 'drill' && (
        <MockDrill
          items={view.result.answers.filter((a) => !a.ok).map((a) => a.q.item)}
          lang={lang}
          s={s}
          busy={busy}
          onAgain={() => {
            logEvent('mock_drill', { level, step: 'done' });
            start('drill');
          }}
          onClose={(finished) => {
            if (!finished) return setView({ name: 'result', result: view.result });
            logEvent('mock_drill', { level, step: 'done' });
            home();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: C.bg } });
