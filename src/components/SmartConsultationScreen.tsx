import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Info,
  PawPrint,
  RefreshCw,
  Scale,
  Search,
  Send,
  Sparkles,
  Syringe,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { colors, fonts } from '../theme';
import type { ConsultationResponse } from '../services/consultation';
import { BottomNavigation, type AppTabIndex } from './BottomNavigation';
import { ScreenSafeArea as SafeAreaView } from './ScreenSafeArea';

export interface MessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  relatedAnimals?: {
    tagNumber: string;
    name?: string;
    category: string;
    detail: string;
  }[];
}

interface SmartConsultationScreenProps {
  alertCount: number;
  onAskQuestion: (question: string) => Promise<ConsultationResponse>;
  onTabChange: (tabIndex: AppTabIndex) => void;
}

const SUGGESTED_TOPICS = [
  {
    icon: 'health',
    title: 'Saúde',
    questions: [
      'Quais animais estão com vacinação atrasada?',
      'Quais manejos sanitários estão pendentes?',
    ],
  },
  {
    icon: 'reproduction',
    title: 'Reprodução',
    questions: [
      'Quais vacas têm parto próximo?',
      'Quais partos estão previstos para esta semana?',
    ],
  },
  {
    icon: 'production',
    title: 'Produção',
    questions: [
      'Quais animais tiveram maior ganho de peso?',
      'Como está a evolução do peso do rebanho?',
    ],
  },
  {
    icon: 'handling',
    title: 'Manejo',
    questions: [
      'Quais manejos estão pendentes esta semana?',
      'Quais manejos estão atrasados?',
    ],
  },
];

export function SmartConsultationScreen({
  alertCount,
  onAskQuestion,
  onTabChange,
}: SmartConsultationScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const [queryHistory, setQueryHistory] = useState<MessageItem[]>([]);
  const [areSuggestionsExpanded, setAreSuggestionsExpanded] = useState(true);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [queryHistory, isLoading, isUnavailable]);

  async function onSendQuery(query: string, isRetry = false) {
    const trimmedQuery = query.trim();
    if (!trimmedQuery || isLoading || (isUnavailable && !isRetry)) return;

    Keyboard.dismiss();
    setSearchQuery(isRetry ? searchQuery : '');
    if (!isRetry) {
      setAreSuggestionsExpanded(false);
      setQueryHistory((current) => [
        ...current,
        {
          id: `user-${Date.now()}`,
          sender: 'user',
          text: trimmedQuery,
          timestamp: 'Agora',
        },
      ]);
    }
    setIsLoading(true);
    setIsUnavailable(false);

    try {
      const response = await onAskQuestion(trimmedQuery);
      setQueryHistory((current) => [
        ...current,
        {
          ...response,
          id: `assistant-${Date.now()}`,
          sender: 'assistant',
          timestamp: 'Agora',
        },
      ]);
      setFailedQuery(null);
    } catch {
      setFailedQuery(trimmedQuery);
      setIsUnavailable(true);
    } finally {
      setIsLoading(false);
    }
  }

  function onSelectQuickChip(chipText: string) {
    if (isUnavailable || isLoading) return;
    setSearchQuery(chipText);
  }

  function retryFailedQuery() {
    if (failedQuery) void onSendQuery(failedQuery, true);
  }

  const canSend = searchQuery.trim().length > 0 && !isLoading && !isUnavailable;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <View style={styles.topBar}>
          <View style={styles.logoMark}>
            <Sparkles color={colors.white} size={20} strokeWidth={2.4} />
          </View>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.topBarTitle}>
            Consulta Inteligente
          </Text>
          <View
            accessibilityLabel={isUnavailable ? 'Consulta indisponível' : 'Consulta via internet'}
            style={[styles.connectionBadge, isUnavailable && styles.connectionBadgeOffline]}
          >
            {isUnavailable
              ? <WifiOff color={colors.warning} size={16} />
              : <Wifi color={colors.success} size={16} />}
            <Text style={[styles.connectionText, isUnavailable && styles.connectionTextOffline]}>
              {isUnavailable ? 'Indisponível' : 'Via internet'}
            </Text>
          </View>
        </View>

        <View style={styles.scopeBanner}>
          <Info color={colors.primary} size={20} strokeWidth={2.2} />
          <Text style={styles.scopeText}>
            Pesquise em linguagem natural sobre o histórico, vacinas, pesagens e manejos do seu rebanho cadastrado.
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.conversationContent}
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
        >
          {isUnavailable ? (
            <OfflineCard onSeeAnimals={() => onTabChange(1)} onRetry={retryFailedQuery} />
          ) : null}

          {!isUnavailable ? (
            <SuggestedQuestions
              disabled={isLoading}
              expanded={areSuggestionsExpanded}
              hasConversation={queryHistory.length > 0}
              onSelectQuestion={onSelectQuickChip}
              onToggle={() => setAreSuggestionsExpanded((expanded) => !expanded)}
              selectedQuestion={searchQuery}
            />
          ) : null}

          {queryHistory.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {isLoading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator color={colors.primary} size="small" />
              <Text style={styles.loadingText}>Consultando registros cadastrados do rebanho...</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.composer}>
          <View style={styles.inputShell}>
            <Search color={colors.muted} size={20} />
            <TextInput
              accessibilityLabel="Pergunte sobre seu rebanho"
              editable={!isUnavailable && !isLoading}
              onChangeText={setSearchQuery}
              onSubmitEditing={() => onSendQuery(searchQuery)}
              placeholder="Pergunte sobre seu rebanho..."
              placeholderTextColor={colors.muted}
              returnKeyType="send"
              style={styles.queryInput}
              value={searchQuery}
            />
            <Pressable
              accessibilityLabel="Enviar consulta"
              accessibilityRole="button"
              disabled={!canSend}
              onPress={() => onSendQuery(searchQuery)}
              style={({ pressed }) => [styles.sendButton, !canSend && styles.sendButtonDisabled, pressed && canSend && styles.sendButtonPressed]}
            >
              <Send color={colors.white} size={20} strokeWidth={2.4} />
            </Pressable>
          </View>
          <Text style={styles.consultOnlyNote}>
            Sua pergunta é enviada ao Gemini para interpretação; os registros do rebanho não são enviados à IA.
          </Text>
        </View>

        <BottomNavigation activeTab={3} alertCount={alertCount} onTabChange={onTabChange} />
      </View>
    </SafeAreaView>
  );
}

function SuggestedQuestions({
  disabled,
  expanded,
  hasConversation,
  onSelectQuestion,
  onToggle,
  selectedQuestion,
}: {
  disabled: boolean;
  expanded: boolean;
  hasConversation: boolean;
  onSelectQuestion: (question: string) => void;
  onToggle: () => void;
  selectedQuestion: string;
}) {
  return (
    <View style={styles.suggestions}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={({ pressed }) => [styles.suggestionsHeader, pressed && styles.chipPressed]}
      >
        <View style={styles.suggestionsIntro}>
          <Text style={styles.suggestionsTitle}>
            {hasConversation ? 'Mais perguntas' : 'O que você quer acompanhar?'}
          </Text>
          {expanded ? (
            <Text style={styles.suggestionsSubtitle}>Escolha uma pergunta para editar ou escreva a sua abaixo.</Text>
          ) : null}
        </View>
        {expanded
          ? <ChevronUp color={colors.muted} size={20} />
          : <ChevronDown color={colors.muted} size={20} />}
      </Pressable>
      {expanded ? (
        <View style={styles.topicGrid}>
          {SUGGESTED_TOPICS.map((topic) => (
            <View key={topic.title} style={styles.topicCard}>
              <View style={styles.topicHeading}>
                <TopicIcon name={topic.icon} />
                <Text style={styles.topicTitle}>{topic.title}</Text>
              </View>
              {topic.questions.map((question) => {
                const selected = selectedQuestion === question;
                return (
                  <Pressable
                    accessibilityLabel={`Preencher consulta: ${question}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={disabled}
                    key={question}
                    onPress={() => onSelectQuestion(question)}
                    style={({ pressed }) => [
                      styles.suggestedQuestion,
                      selected && styles.suggestedQuestionSelected,
                      pressed && styles.chipPressed,
                      disabled && styles.disabled,
                    ]}
                  >
                    <Text style={[styles.suggestedQuestionText, selected && styles.suggestedQuestionTextSelected]}>
                      {question}
                    </Text>
                    <ChevronRight color={selected ? colors.primary : colors.muted} size={16} />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TopicIcon({ name }: { name: string }) {
  if (name === 'health') return <Syringe color={colors.primary} size={18} />;
  if (name === 'reproduction') return <Calendar color={colors.primary} size={18} />;
  if (name === 'production') return <Scale color={colors.primary} size={18} />;
  return <Clock color={colors.primary} size={18} />;
}

function OfflineCard({ onRetry, onSeeAnimals }: { onRetry: () => void; onSeeAnimals: () => void }) {
  return (
    <View style={styles.offlineCard}>
      <View style={styles.offlineIcon}>
        <WifiOff color={colors.warning} size={25} strokeWidth={2.2} />
      </View>
      <Text accessibilityRole="header" style={styles.offlineTitle}>Consulta Inteligente indisponível no momento.</Text>
      <Text style={styles.offlineMessage}>
        Esta consulta precisa de conexão à internet. Tente novamente quando o serviço estiver disponível.
      </Text>
      <View style={styles.offlineActions}>
        <Pressable accessibilityRole="button" onPress={onSeeAnimals} style={styles.secondaryButton}>
          <PawPrint color={colors.muted} size={18} />
          <Text style={styles.secondaryButtonText}>Voltar aos animais</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
          <RefreshCw color={colors.warning} size={18} />
          <Text style={styles.retryButtonText}>Tentar novamente</Text>
        </Pressable>
      </View>
    </View>
  );
}

function MessageBubble({ message }: { message: MessageItem }) {
  if (message.sender === 'user') {
    return (
      <View style={styles.userMessage}>
        <Text style={styles.userMessageText}>{message.text}</Text>
        <Text style={styles.userTimestamp}>{message.timestamp}</Text>
      </View>
    );
  }

  return (
    <View style={styles.answerCard}>
      <View style={styles.answerHeader}>
        <View style={styles.answerLogo}><Sparkles color={colors.primary} size={18} /></View>
        <Text style={styles.answerLabel}>RebanhoSmart IA</Text>
        <Text style={styles.answerTimestamp}>{message.timestamp}</Text>
      </View>
      <Text style={styles.answerText}>{message.text}</Text>
      {message.relatedAnimals?.map((animal, index) => (
        <View key={`${message.id}-${index}`} style={styles.relatedAnimal}>
          <View style={styles.animalHeading}>
            <Text style={styles.animalTag}>{animal.tagNumber}</Text>
            {animal.name ? <Text style={styles.animalName}>{animal.name}</Text> : null}
          </View>
          <Text style={styles.animalCategory}>{animal.category}</Text>
          <View style={styles.animalDetail}>
            <DetailIcon detail={animal.detail} />
            <Text style={styles.animalDetailText}>{animal.detail}</Text>
          </View>
        </View>
      ))}
      <Text style={styles.answerFooter}>
        Você pode visualizar o prontuário completo desses animais na aba Animais ou consultar manejos pela navegação do aplicativo.
      </Text>
    </View>
  );
}

function DetailIcon({ detail }: { detail: string }) {
  if (detail.toLocaleLowerCase('pt-BR').includes('kg')) return <Scale color={colors.muted} size={17} />;
  if (detail.toLocaleLowerCase('pt-BR').includes('vacina')) return <Syringe color={colors.muted} size={17} />;
  if (detail.toLocaleLowerCase('pt-BR').includes('parto') || detail.toLocaleLowerCase('pt-BR').includes('previsão')) {
    return <Calendar color={colors.muted} size={17} />;
  }
  return <Clock color={colors.muted} size={17} />;
}

const styles = StyleSheet.create({
  safeArea: { alignItems: 'center', backgroundColor: colors.page, flex: 1 },
  screen: { backgroundColor: colors.page, flex: 1, maxWidth: 390, width: '100%' },
  topBar: { alignItems: 'center', backgroundColor: colors.white, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 9, minHeight: 62, paddingHorizontal: 14 },
  logoMark: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 10, height: 38, justifyContent: 'center', width: 38 },
  topBarTitle: { color: colors.text, flex: 1, fontFamily: fonts.bold, fontSize: 20, lineHeight: 27 },
  connectionBadge: { alignItems: 'center', backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 34, paddingHorizontal: 9 },
  connectionBadgeOffline: { backgroundColor: colors.warningBackground, borderColor: colors.warningBorder },
  connectionText: { color: colors.success, fontFamily: fonts.semibold, fontSize: 14 },
  connectionTextOffline: { color: colors.warning },
  scopeBanner: { alignItems: 'flex-start', backgroundColor: colors.white, borderColor: '#E2E8F0', borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 12, padding: 12 },
  scopeText: { color: colors.muted, flex: 1, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  suggestions: { gap: 12, paddingBottom: 8 },
  suggestionsHeader: { alignItems: 'center', borderRadius: 8, flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 2 },
  suggestionsIntro: { gap: 3, paddingHorizontal: 2 },
  suggestionsTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 18, lineHeight: 25 },
  suggestionsSubtitle: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  topicGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  topicCard: { backgroundColor: colors.white, borderColor: '#E2E8F0', borderRadius: 11, borderWidth: 1, gap: 7, padding: 10, width: '48%' },
  topicHeading: { alignItems: 'center', flexDirection: 'row', gap: 7, marginBottom: 1 },
  topicTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  suggestedQuestion: { alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 8, flexDirection: 'row', gap: 3, justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 7, paddingVertical: 5 },
  suggestedQuestionSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 1 },
  suggestedQuestionText: { color: colors.muted, flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 17 },
  suggestedQuestionTextSelected: { color: colors.primary },
  chipPressed: { backgroundColor: '#DCE7FB' },
  disabled: { opacity: 0.6 },
  conversationContent: { flexGrow: 1, gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  userMessage: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderRadius: 14, borderBottomRightRadius: 4, maxWidth: '88%', paddingHorizontal: 14, paddingVertical: 10 },
  userMessageText: { color: colors.white, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  userTimestamp: { color: '#E2F5E4', fontFamily: fonts.regular, fontSize: 14, marginTop: 4, textAlign: 'right' },
  answerCard: { alignSelf: 'stretch', backgroundColor: colors.white, borderColor: '#E2E8F0', borderRadius: 12, borderWidth: 1, gap: 10, padding: 13 },
  answerHeader: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  answerLogo: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  answerLabel: { color: colors.primary, flex: 1, fontFamily: fonts.semibold, fontSize: 16 },
  answerTimestamp: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14 },
  answerText: { color: colors.text, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 },
  relatedAnimal: { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', borderRadius: 9, borderWidth: 1, gap: 3, padding: 10 },
  animalHeading: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  animalTag: { color: colors.text, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  animalName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  animalCategory: { color: colors.muted, fontFamily: fonts.regular, fontSize: 16, lineHeight: 21 },
  animalDetail: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 2 },
  animalDetailText: { color: colors.muted, flex: 1, fontFamily: fonts.medium, fontSize: 16, lineHeight: 22 },
  answerFooter: { borderTopColor: '#E2E8F0', borderTopWidth: 1, color: colors.muted, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, paddingTop: 9 },
  loadingCard: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.white, borderColor: '#E2E8F0', borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 9, minHeight: 48, paddingHorizontal: 12 },
  loadingText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 16 },
  offlineCard: { alignItems: 'center', backgroundColor: colors.warningBackground, borderColor: colors.warningBorder, borderRadius: 12, borderWidth: 1, gap: 9, marginTop: 6, padding: 16 },
  offlineIcon: { alignItems: 'center', backgroundColor: '#FDE68A', borderRadius: 26, height: 52, justifyContent: 'center', width: 52 },
  offlineTitle: { color: colors.warning, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, textAlign: 'center' },
  offlineMessage: { color: colors.warning, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  offlineActions: { alignSelf: 'stretch', gap: 8, marginTop: 4 },
  secondaryButton: { alignItems: 'center', backgroundColor: colors.white, borderColor: '#D6A63B', borderRadius: 9, borderWidth: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48 },
  secondaryButtonText: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 16 },
  retryButton: { alignItems: 'center', flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48 },
  retryButtonText: { color: colors.warning, fontFamily: fonts.semibold, fontSize: 16 },
  composer: { backgroundColor: colors.page, gap: 5, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 7 },
  inputShell: { alignItems: 'center', backgroundColor: colors.white, borderColor: '#CBD5E1', borderRadius: 28, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 54, paddingLeft: 15, paddingRight: 4 },
  queryInput: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 16, minHeight: 50 },
  sendButton: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 24, height: 46, justifyContent: 'center', width: 46 },
  sendButtonDisabled: { backgroundColor: '#94A3B8' },
  sendButtonPressed: { backgroundColor: colors.primaryActive },
  consultOnlyNote: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, textAlign: 'center' },
});
