import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { isServerUnreachable, serverMessageOf } from '@app/core';
import { fontFamilies } from '@app/ui';
import ScreenHeader from '../../../components/ScreenHeader';
import { TAB_BAR_CLEARANCE } from '../../../navigation/tabBarLayout';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { useKeyboardOverlap } from '../../../hooks/useKeyboardOverlap';
import RecordState from './RecordState';

/** One record read in full by its id; a failure keeps the server's words ('' when none). */
export const useRecordDetail = <T,>(fetcher: (id: number) => Promise<T>, id: number) => {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** How the last read failed: the answer's status (null when none came), and whether no answer came at all. */
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  /** The answer's own status title ("Not Found") — words from the server, though not about this record. */
  const [serverTitle, setServerTitle] = useState('');
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial') setIsLoading(true);
      else setIsRefreshing(true);
      try {
        const response = await fetcherRef.current(id);
        setData(response);
        setError(null);
        setErrorStatus(null);
        setIsOffline(false);
        setServerTitle('');
      } catch (e: any) {
        console.log('getRecord error ==>', e?.message);
        // A failed pull keeps the record already on screen.
        if (mode === 'initial') {
          const status = Number(e?.status);
          setData(null);
          setError(serverMessageOf(e));
          setErrorStatus(Number.isFinite(status) && status > 0 ? status : null);
          setIsOffline(isServerUnreachable(e));
          const title = e?.data?.title;
          // Only a short line of words — never a proxy's HTML page.
          setServerTitle(typeof title === 'string' && !title.trim().startsWith('<') ? title.trim() : '');
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  return {
    data,
    isLoading,
    isRefreshing,
    error,
    errorStatus,
    isOffline,
    serverTitle,
    retry: () => load('initial'),
    refresh: () => load('refresh'),
  };
};

interface RecordDetailScreenProps {
  title: string;
  subtitle?: string;
  isLoading: boolean;
  isRefreshing: boolean;
  /** Null when read; the server's words ('' for none) when it failed. */
  error: string | null;
  /** Ours, for when the server said nothing — "This report couldn't be opened." */
  errorFallback: string;
  onRetry: () => void;
  onRefresh: () => void;
  /** An action at the right of the header — a button, say. */
  headerRight?: ReactNode;
  /**
   * Room under the last card. The default leaves room for the tab bar; a screen
   * opened from the drawer (no tab bar) passes `insets.bottom + 24`.
   */
  bottomPadding?: number;
  /** The screen's main action, pinned under the scroll (above the keyboard) once the record is read. */
  footer?: ReactNode;
  children?: ReactNode;
}

/** The frame every record opened from the Reports page sits in. */
export const RecordDetailScreen = ({
  title,
  subtitle,
  isLoading,
  isRefreshing,
  error,
  errorFallback,
  onRetry,
  onRefresh,
  headerRight,
  bottomPadding,
  footer,
  children,
}: RecordDetailScreenProps) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');
  // The keyboard covers the window's bottom on Android 15+ (edge to edge): the frame moves up by
  // the part it covers, so a field being typed in, and a pinned footer, stay in view.
  const rootRef = useRef<View>(null);
  const { overlap, isKeyboardOpen, remeasure } = useKeyboardOverlap(rootRef);
  const showFooter = !!footer && !isLoading && error === null;
  const scrollBottom = isKeyboardOpen ? 24 : showFooter ? 16 : bottomPadding ?? insets.bottom + TAB_BAR_CLEARANCE;
  const footerBottom = isKeyboardOpen ? 12 : insets.bottom + 12;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <View ref={rootRef} onLayout={remeasure} style={[styles.container, { paddingBottom: overlap }]}>
        <ScreenHeader title={title} subtitle={subtitle} leading="back" right={headerRight} />
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: scrollBottom }]}
          refreshControl={
            error === null && !isLoading ? (
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                colors={[theme.colors.primary]}
                tintColor={theme.colors.primary}
              />
            ) : undefined
          }
        >
          {isLoading ? (
            <RecordState loading />
          ) : error !== null ? (
            <RecordState
              isError
              title={errorFallback}
              hint={error || undefined}
              actionLabel={t('reports.tryAgain')}
              onAction={onRetry}
            />
          ) : (
            children
          )}
        </ScrollView>
        {showFooter ? (
          <View
            style={[
              styles.footer,
              {
                backgroundColor: theme.colors.surface,
                borderTopColor: theme.colors.outlineVariant,
                paddingBottom: footerBottom,
              },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
};

/** A white card holding one part of a record. */
export const DetailCard = ({ children, style }: { children: ReactNode; style?: object }) => {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.colors.surface }, style]}>{children}</View>;
};

/** A part's heading — small, upper case, in the brand colour. */
export const DetailHeading = ({ icon, children }: { icon?: string; children: ReactNode }) => {
  const theme = useTheme();
  return (
    <View style={styles.headingRow}>
      {icon ? <Icon name={icon} size={15} color={theme.colors.primary} /> : null}
      <Text style={[styles.heading, { color: theme.colors.primary }]}>{children}</Text>
    </View>
  );
};

/**
 * Label / value pairs two to a row; a pair without a value is left out, and so is the grid when
 * none has one. A `wide` pair (an address, a note) takes the whole row.
 */
export const DetailFacts = ({ facts }: { facts: { label: string; value?: string | null; wide?: boolean }[] }) => {
  const theme = useTheme();
  const shown = facts.filter(fact => (fact.value ?? '').trim());
  if (!shown.length) return null;
  return (
    <View style={[styles.facts, { backgroundColor: theme.colors.surfaceVariant }]}>
      {shown.map(fact => (
        <View key={fact.label} style={[styles.fact, fact.wide ? styles.factWide : null]}>
          <Text style={[styles.factLabel, { color: theme.colors.onSurfaceVariant }]}>
            {fact.label}
          </Text>
          <Text selectable style={[styles.factValue, { color: theme.colors.onSurface }]}>
            {fact.value}
          </Text>
        </View>
      ))}
    </View>
  );
};

/** A muted line for a record with nothing in it. */
export const DetailNote = ({ icon, children }: { icon: string; children: ReactNode }) => {
  const theme = useTheme();
  return (
    <View style={[styles.note, { backgroundColor: theme.colors.surfaceVariant }]}>
      <Icon name={icon} size={18} color={theme.colors.onSurfaceVariant} />
      <Text style={[styles.noteText, { color: theme.colors.onSurfaceVariant }]}>{children}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 12,
    flexGrow: 1,
  },
  card: {
    borderRadius: 16,
    padding: 14,
    elevation: 1,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  heading: {
    fontFamily: fontFamilies.bold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  fact: {
    width: '50%',
    paddingRight: 8,
    paddingBottom: 10,
  },
  factWide: {
    width: '100%',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  factLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
  },
  factValue: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    marginTop: 2,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    padding: 12,
  },
  noteText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
  },
});
