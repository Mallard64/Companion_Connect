import React, { useState, useEffect, useRef } from "react";
import '../styles/JournalManager.css';
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonTextarea,
  IonButton,
  IonIcon,
  IonItem,
  IonToast,
  IonSpinner,
  IonText,
  IonProgressBar,
  IonChip,
  IonLabel,
  IonAvatar,
  useIonViewWillEnter,
} from "@ionic/react";
import { send, mic, micOff, download, sparkles, person, heart, time, happy } from "ionicons/icons";
import { Preferences } from "@capacitor/preferences";
import { EmojiPicker } from "./EmojiPicker";
import { StorageUtil } from '../utils/storage.utils';
import * as colors from "./colors";

// Core CSS imports for Ionic components
import "@ionic/react/css/core.css";
import "@ionic/react/css/normalize.css";
import "@ionic/react/css/structure.css";
import "@ionic/react/css/typography.css";

interface JournalMessage {
  id: string;
  content: string;
  isFromUser: boolean;
  timestamp: Date;
  messageType?: string;
}

export interface UserProfile {
  userName: string;
  userAge: number;
  userPronouns: string;
  userPrefTime: string;
  interests: string[];
  goals: string[];
  challenges: string[];
  currentMood: string;
  communicationStyle: string;
  motivationalStyle: string;
  conversationCount: number;
  lastChatDate: string;
  relationshipLevel: string;
}

interface AppSettings {
  aiName: string;
  personality: string;
  typingSpeed: number;
  responseDelay: number;
  enableSpeechToText: boolean;
  maxChatHistory: number;
  enableEmojis: boolean;
  enableTypingAnimation: boolean;
  enableNotifications: boolean;
}

const defaultUserProfile: UserProfile = {
  userName: "",
  userAge: 0,
  userPronouns: "",
  userPrefTime: "",
  interests: [],
  goals: [],
  challenges: [],
  currentMood: "",
  communicationStyle: "",
  motivationalStyle: "",
  conversationCount: 0,
  lastChatDate: "",
  relationshipLevel: "new",
};

const defaultAppSettings: AppSettings = {
  aiName: "Companion",
  personality: "supportive",
  typingSpeed: 50,
  responseDelay: 1000,
  enableSpeechToText: true,
  maxChatHistory: 100,
  enableEmojis: true,
  enableTypingAnimation: true,
  enableNotifications: true,
};

const STARTER_PROMPTS = [
  "How are you feeling today, and what's contributing to that?",
  "What's one thing you're looking forward to this week?",
  "Describe a recent interaction that made you think.",
];

const FOLLOW_UPS = [
  {
    check: (msg: string) => msg && /\b(plan|will|going to|look forward|hope|future)\b/i.test(msg),
    fn: (msg: string) => `What are you hoping will happen, and how might you prepare for it?`,
  },
  {
    check: (msg: string) => msg && /\b(started|begin|new|project|working on|trying|goal)\b/i.test(msg),
    fn: (msg: string) => `What inspired you to pursue this, and what are your first steps?`,
  },
  {
    check: (msg: string) => msg && /\b(feel|felt|emotion|experience|affect|impact)\b/i.test(msg),
    fn: (msg: string) => `How did that make you feel?`,
  },
  {
    check: (msg: string) => msg && /\b(problem|issue|challenge|difficult|hard|struggle)\b/i.test(msg),
    fn: (msg: string) => `What did you learn from this challenge?`,
  },  
  {
     check: (msg: string) => true,
     fn: (msg: string) => ``,
  },
];

const JournalManager: React.FC = () => {
  const [messages, setMessages] = useState<JournalMessage[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recognition, setRecognition] = useState<any>(null);
  const [showToast, setShowToast] = useState("");
  const [appSettings, setAppSettings] = useState<AppSettings>(defaultAppSettings);
  const [userProfile, setUserProfile] = useState<UserProfile>(defaultUserProfile);
  const contentRef = useRef<HTMLIonContentElement>(null);
  const starterSent = useRef(false)

  const [emojiPickerOpen, setEmojiPickerOpen] = useState<null | string>(null);
  const [emojiSearch, setEmojiSearch] = useState("");
  const [reactions, setReactions] = useState<{ [id: string]: string[] }>({});

  const generateStarterPrompt = async (): Promise<string> => {
    try {
      const res = await fetch("/.netlify/functions/openai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-3.5-turbo",
          messages: [
            {
              role: "system",
              content:
                "You are a journaling companion. Start a new journaling conversation with a thoughtful, open-ended question that encourages self-reflection. Do not repeat previous questions.",
            },
          ],
          max_tokens: 60,
          temperature: 0.9,
        }),
      });
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() || "How are you feeling today?";
    } catch (err) {
      return "How are you feeling today?";
    }
  };

  useEffect(() => {
    const initialize = async () => {
      await loadAppSettings();
      await loadUserProfile();
      if (!starterSent.current && messages.length === 0) {
        starterSent.current = true;
        setIsTyping(true);
        const starter = await generateStarterPrompt();
        addMessage(starter, false, "greeting");
        setIsTyping(false);
      }
    };
    
    initialize();
    initSpeech();
  }, []);

  // Load settings when view enters
  useIonViewWillEnter(() => {
    loadAppSettings();
    loadUserProfile();
  });

  const loadAppSettings = async () => {
    try {
      const savedSettings = await StorageUtil.get<any>('chat_settings', null);
      if (savedSettings) {
        const merged = { ...defaultAppSettings, ...savedSettings };
        setAppSettings(merged);
      } else {
        setAppSettings(defaultAppSettings);
      }
    } catch (error) {
      console.error("Error loading settings:", error);
    }
  };

  const loadUserProfile = async () => {
    try {
      const profile = await StorageUtil.get<any>('user_profile', {});
      if (profile && Object.keys(profile).length > 0) {
        const merged = { ...defaultUserProfile, ...profile };
        setUserProfile(merged);
      } else {
        setUserProfile(defaultUserProfile);
      }
    } catch (error) {
      console.error("Error loading user profile:", error);
    }
  };

  const initSpeech = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const r = new SpeechRecognition();
    r.lang = "en-US";
    r.continuous = false;
    r.interimResults = false;
    r.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setInput(transcript);
      setIsRecording(false);
    };
    r.onerror = () => setIsRecording(false);
    r.onend = () => setIsRecording(false);
    setRecognition(r);
  };

  const toggleRecording = () => {
    if (!recognition) return;
    if (isRecording) {
      recognition.stop();
    } else {
      recognition.start();
    }
    setIsRecording(!isRecording);
  };

  const addMessage = (
    text: string,
    fromUser: boolean,
    messageType: string = "text"
  ) => {
    const newMsg: JournalMessage = {
      id: Date.now().toString(),
      content: text,
      isFromUser: fromUser,
      timestamp: new Date(),
      messageType,
    };
    
    setMessages((prev) => {
      const updated = [...prev, newMsg];
      if (updated.length > appSettings.maxChatHistory) {
        return updated.slice(-appSettings.maxChatHistory);
      }
      return updated;
    });
    
    // Scroll to bottom with proper animation
    setTimeout(() => {
      if (contentRef.current) {
        try {
          contentRef.current.scrollToBottom(300);
        } catch (error) {
          console.warn('Scroll error:', error);
        }
      }
    }, 500);
    
    // Notify mood update
    try {
      const ev = new CustomEvent('mood-updated', { detail: { reason: 'journal-add', time: new Date().toISOString() } });
      window.dispatchEvent(ev as Event);
    } catch (e) {
      // ignore
    }
    
    return newMsg;
  };

  const sendMessage = async () => {
    if (!input.trim() || isTyping) return;
    setSessionEnded(false);
    const userText = input.trim();
    setInput("");
    
    // Add user message
    addMessage(userText, true, "text");
    
    // Update user profile
    await updateUserProfile(userText);
    
    // Generate AI response
    setIsTyping(true);
    const aiReply = await callOpenAI(userText);
    if (aiReply) {
      const messageType = determineMessageType(aiReply);
      addMessage(aiReply, false, messageType);
    } else {
      addMessage("Sorry, I had trouble responding. Please try again.", false, "system");
    }
    setIsTyping(false);
  };
  
  const determineMessageType = (response: string): string => {
    const lower = response.toLowerCase();
    if (
      containsAny(lower, [
        "you are",
        "you can",
        "you deserve",
        "you're capable",
      ])
    )
      return "affirmation";
    if (response && response.includes("?")) return "question";
    return "text";
  };

  const containsAny = (text: string, keywords: string[]): boolean => {
    return text && keywords.some((keyword) => keyword && text.includes(keyword));
  };
  
  // User Profile Updates
  const updateUserProfile = async (input: string) => {
    const updates: Partial<UserProfile> = {
      conversationCount: userProfile.conversationCount + 1,
      lastChatDate: new Date().toISOString(),
    };

    const lowerInput = input.toLowerCase();

    // Extract interests only if explicitly mentioned
    if (
      containsAny(lowerInput, [
        "i love",
        "i enjoy",
        "i like",
        "i'm into",
        "i'm passionate about",
      ])
    ) {
      const interests = extractInterests(lowerInput);
      if (interests.length > 0) {
        updates.interests = [
          ...new Set([...userProfile.interests, ...interests]),
        ];
      }
    }

    // AI-based mood detection
    let detectedMood = "unknown";
    try {
      const moodPrompt = `Reply with one word only that best describes how the user feels.\n\nExamples:\n"I am happy" -> happy\n"I am sad" -> sad\n"I hate myself" -> sad\n"I'm so angry" -> angry\n"I'm exhausted" -> tired\n"I'm worried" -> anxious\n"I'm okay" -> neutral\n"I feel nothing" -> neutral\n"I don't know" -> unknown\n\nMessage: "${input}"`;
      
      // Try Netlify function first
      let res = await fetch("/.netlify/functions/openai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-3.5-turbo",
          messages: [
            { role: "user", content: moodPrompt },
          ],
          max_tokens: 5,
          temperature: 0.3,
        }),
      });
      
      if (!res.ok) {
        // Fall back to direct API
        const OPENAI_API_KEY = import.meta.env.VITE_OPENAI_API_KEY;
        if (OPENAI_API_KEY) {
          res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: "gpt-3.5-turbo",
              messages: [
                { role: "user", content: moodPrompt },
              ],
              max_tokens: 5,
              temperature: 0.3,
            }),
          });
        }
      }
      
      if (res && res.ok) {
        const data = await res.json();
        detectedMood = (data.choices?.[0]?.message?.content || "unknown").toLowerCase().trim();
      } else {
        detectedMood = "unknown";
      }
    } catch (err) {
      console.error("Mood detection error:", err);
      detectedMood = "unknown";
    }
    
    // Persist mood_history entry
    try {
      const history = (await StorageUtil.get<any[]>('mood_history', [])) || [];
      history.unshift({ date: new Date().toISOString(), mood: detectedMood });
      if (history.length > 50) history.splice(50);
      await StorageUtil.set('mood_history', history);
    } catch (e) {
      console.warn('Failed to append journal mood to mood_history:', e);
    }
    
    updates.currentMood = detectedMood;
    
    // Notify other components of mood change
    try {
      const ev = new CustomEvent('mood-updated', { detail: { mood: detectedMood, time: new Date().toISOString(), source: 'journal' } });
      window.dispatchEvent(ev as Event);
    } catch {}

    // Update relationship level
    if (userProfile.conversationCount >= 20) {
      updates.relationshipLevel = "close";
    } else if (userProfile.conversationCount >= 5) {
      updates.relationshipLevel = "familiar";
    }

    const updatedProfile = { ...userProfile, ...updates };
    await saveUserProfile(updatedProfile);
  };

  const saveUserProfile = async (profile: UserProfile) => {
    try {
      await StorageUtil.set('user_profile', profile);
      setUserProfile(profile);
    } catch (error) {
      console.error("Error saving user profile:", error);
    }
  };

  const extractInterests = (input: string): string[] => {
    const interestKeywords = [
      "music",
      "reading",
      "gaming",
      "sports",
      "art",
      "cooking",
      "travel",
      "movies",
      "books",
      "exercise",
      "yoga",
      "meditation",
      "photography",
      "writing",
      "dancing",
      "singing",
    ];
    return interestKeywords.filter((keyword) => keyword && input && input.includes(keyword));
  };


  const generateSystemPrompt = (): string => {
    const personalityDescriptions: Record<string, string> = {
      supportive:
        "You are a supportive and caring journaling companion. You listen with empathy, offer encouragement, and help users feel understood. Use a warm, gentle tone for journaling reflection.",
      energetic:
        "You are an energetic and enthusiastic journaling companion. You're upbeat, motivational, and help users feel excited about their self-discovery. Use an exciting tone for reflective journaling.",
      wise: "You are a wise and thoughtful journaling companion. You offer deep insights, encourage reflection, and help users find their own answers through thoughtful questions.",
    };

    let prompt =
      personalityDescriptions[appSettings.personality] ||
      personalityDescriptions.supportive;
    prompt += ` Your name is ${appSettings.aiName}. Help users unpack their thoughts, explore emotions, and reflect deeply. Keep responses concise (1-3 sentences). Be genuine and authentic.`;

    if (userProfile.userName) {
      prompt += ` The user's name is ${userProfile.userName}.`;
      if (userProfile.userAge > 0)
        prompt += ` They are ${userProfile.userAge} years old.`;
      if (userProfile.userPronouns)
        prompt += ` Their pronouns are ${userProfile.userPronouns}.`;
    }

    prompt += ` Your relationship level is: ${userProfile.relationshipLevel}.`;
    if (userProfile.conversationCount > 0) {
      prompt += ` You've had ${userProfile.conversationCount} conversations together.`;
    }

    if (userProfile.interests.length > 0) {
      prompt += ` Their interests: ${userProfile.interests.join(", ")}.`;
    }
    if (userProfile.goals.length > 0) {
      prompt += ` Current goals: ${userProfile.goals.slice(0, 3).join("; ")}.`;
    }
    if (userProfile.currentMood) {
      prompt += ` Current mood: ${userProfile.currentMood}.`;
    }

    return prompt;
  };

  const callOpenAI = async (userMessage: string): Promise<string> => {
    const systemPrompt = generateSystemPrompt();
    const history = messages.slice(-10).map((m) => ({
      role: m.isFromUser ? "user" : "assistant",
      content: m.content,
    }));

    const followUpObj = FOLLOW_UPS.find(f => f.check(userMessage || "")) || FOLLOW_UPS[FOLLOW_UPS.length - 1];
    const followUp = followUpObj.fn(userMessage || "");

    try {
      // Try Netlify function first
      const res = await fetch("/.netlify/functions/openai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-3.5-turbo",
          messages: [
            { role: "system", content: systemPrompt },
            ...history,
            { role: "user", content: userMessage },
          ],
          max_tokens: 200,
          temperature: 0.7,
        }),
      });

      if (!res.ok) {
        // If Netlify function fails (e.g., in dev mode), fall back to direct API
        console.warn("Netlify function not available, falling back to direct API");
        return await callOpenAIDirect(userMessage, systemPrompt, history, followUp);
      }

      const data = await res.json();
      const aiContent = data.choices?.[0]?.message?.content?.trim() || "";
      return aiContent
        ? `${aiContent}\n\n${followUp}`
        : followUp;
    } catch (err) {
      console.warn("Netlify function error, falling back to direct API:", err);
      return await callOpenAIDirect(userMessage, systemPrompt, history, followUp);
    }
  };

  const callOpenAIDirect = async (userMessage: string, systemPrompt: string, history: any[], followUp: string): Promise<string> => {
    const OPENAI_API_KEY = import.meta.env.VITE_OPENAI_API_KEY;

    if (!OPENAI_API_KEY) {
      console.error("OpenAI API key not found");
      return "";
    }

    try {
      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: "gpt-3.5-turbo",
            messages: [
              { role: "system", content: systemPrompt },
              ...history,
              { role: "user", content: userMessage },
            ],
            max_tokens: 200,
            temperature: 0.7,
          }),
        }
      );

      if (!response.ok) {
        console.error("OpenAI API Error:", response.status);
        return "";
      }

      const data = await response.json();
      const aiContent = data.choices?.[0]?.message?.content?.trim() || "";
      return aiContent
        ? `${aiContent}\n\n${followUp}`
        : followUp;
    } catch (error) {
      console.error("Direct OpenAI API error:", error);
      return "";
    }
  };

  const downloadJournal = () => {
    const text = messages
      .map((m) => `${m.isFromUser ? "You" : "Companion"}: ${m.content}`)
      .join("\n\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `journal_${new Date().toISOString()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const [sessionEnded, setSessionEnded] = useState(false);

  const summarizeSession = async () => {
    setIsTyping(true);
    try {
      const conversation = messages
        .map((m) => `${m.isFromUser ? "User" : "Companion"}: ${m.content}`)
        .join("\n");
      
      // Try Netlify function first
      let res = await fetch("/.netlify/functions/openai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-3.5-turbo",
          messages: [
            {
              role: "system",
              content:
                "You are a journaling companion. Summarize the following journaling session in a supportive, concise way, highlighting key themes and insights.",
            },
            { role: "user", content: conversation },
          ],
          max_tokens: 120,
          temperature: 0.7,
        }),
      });
      
      if (!res.ok) {
        // Fall back to direct API
        const OPENAI_API_KEY = import.meta.env.VITE_OPENAI_API_KEY;
        if (OPENAI_API_KEY) {
          res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: "gpt-3.5-turbo",
              messages: [
                {
                  role: "system",
                  content:
                    "You are a journaling companion. Summarize the following journaling session in a supportive, concise way, highlighting key themes and insights.",
                },
                { role: "user", content: conversation },
              ],
              max_tokens: 120,
              temperature: 0.7,
            }),
          });
        }
      }
      
      if (res && res.ok) {
        const data = await res.json();
        const summary = data.choices?.[0]?.message?.content?.trim() || "Session summary unavailable.";
        addMessage(summary, false);
        setSessionEnded(true);
      } else {
        addMessage("Sorry, I couldn't summarize the session.", false);
      }
    } catch (err) {
      console.error("Session summary error:", err);
      addMessage("Sorry, I couldn't summarize the session.", false);
    }
    setIsTyping(false);
  };

  const newTopic = async () => {
    setIsTyping(true);
    setAiQuestionCount(0); // Reset progress bar BEFORE adding the new starter
    const starter = await generateStarterPrompt();
    setMessages([
        {
        id: Date.now().toString(),
        content: starter,
        isFromUser: false,
        timestamp: new Date(),
        },
    ]);
    setIsTyping(false);
    setSessionEnded(false);
  };
  
  const addReaction = async (messageId: string, emoji: string) => {
    setReactions((prev) => {
      const prevArr = prev[messageId] || [];
      if (prevArr.includes(emoji)) return prev;
      return { ...prev, [messageId]: [...prevArr, emoji] };
    });
    setEmojiPickerOpen(null);
    setEmojiSearch("");
    // Find the message being reacted to
    const msg = messages.find(m => m.id === messageId);
    if (msg && appSettings.enableEmojis) {
      setIsTyping(true);
      const aiReply = await callOpenAI(`(User reacted to: "${msg.content}" with ${emoji})`);
      if (aiReply) addMessage(aiReply, false, "response");
      setIsTyping(false);
    }
  };

  // Get personality color
  const getPersonalityColor = () => {
    switch (appSettings.personality) {
      case "supportive":
        return "#10b981";
      case "energetic":
        return "#f59e0b";
      case "wise":
        return "#8b5cf6";
      default:
        return "#667eea";
    }
  };

  // Get relationship badge
  const getRelationshipBadge = () => {
    const badges = {
      new: { text: "New Friend", color: "#6b7280", icon: person },
      familiar: { text: "Good Friend", color: "#3b82f6", icon: happy },
      close: { text: "Best Friend", color: "#10b981", icon: heart },
    };
    return (
      badges[userProfile.relationshipLevel as keyof typeof badges] || badges.new
    );
  };

  const getMessageStyle = (message: JournalMessage) => {
    return {
      marginBottom: "20px",
      display: "flex",
      flexDirection: "column" as const,
      alignItems: message.isFromUser ? "flex-end" : "flex-start",
      maxWidth: "100%",
    };
  };

  const getMessageContentStyle = (message: JournalMessage) => {
    const baseStyle = {
      maxWidth: "85%",
      padding: "16px 20px",
      borderRadius: "24px",
      wordWrap: "break-word" as const,
      lineHeight: "1.6",
      fontSize: "16px",
      boxShadow: "0 4px 20px rgba(0, 0, 0, 0.08)",
      backdropFilter: "blur(20px)",
      border: "1px solid rgba(255, 255, 255, 0.2)",
      position: "relative" as const,
    };

    if (message.isFromUser) {
      return {
        ...baseStyle,
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
        color: "white",
        borderBottomRightRadius: "8px",
        marginLeft: "auto",
        boxShadow: "0 4px 20px rgba(102, 126, 234, 0.3)",
      };
    } else {
      let background =
        "linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(248, 250, 252, 0.95) 100%)";
      let color = "#2d3748";
      let borderColor = "rgba(226, 232, 240, 0.8)";

      // Different colors for different message types
      if (message.messageType === "greeting") {
        background =
          "linear-gradient(135deg, rgba(139, 92, 246, 0.1) 0%, rgba(219, 39, 119, 0.1) 100%)";
        color = "#8b5cf6";
        borderColor = "rgba(139, 92, 246, 0.2)";
      } else if (message.content && message.content.includes("?")) {
        background =
          "linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(5, 150, 105, 0.1) 100%)";
        color = "#059669";
        borderColor = "rgba(16, 185, 129, 0.2)";
      }

      return {
        ...baseStyle,
        background,
        color,
        borderBottomLeftRadius: "8px",
        border: `1px solid ${borderColor}`,
        boxShadow: "0 4px 20px rgba(102, 126, 234, 0.1)",
      };
    }
  };

  const renderMessage = (m: JournalMessage) => {
    const canReact = appSettings.enableEmojis && !m.isFromUser;
    return (
      <div key={m.id} style={getMessageStyle(m)}>
        <div
          style={{
            ...getMessageContentStyle(m),
            cursor: canReact ? "pointer" : undefined,
          }}
          onClick={() => canReact && setEmojiPickerOpen(m.id)}
          tabIndex={canReact ? 0 : undefined}
          role={canReact ? "button" : undefined}
          aria-label={canReact ? "React to message" : undefined}
        >
          <IonText>{m.content}</IonText>
          {/* Emoji reactions display */}
          {reactions[m.id] && reactions[m.id].length > 0 && (
            <div style={{ marginTop: 8, display: "flex", gap: 4 }}>
              {reactions[m.id].map((emoji, i) => (
                <span key={i} style={{ fontSize: 22 }}>{emoji}</span>
              ))}
            </div>
          )}
        </div>
        {/* Emoji picker modal */}
        {canReact && emojiPickerOpen === m.id && (
          <EmojiPicker
            onSelect={(emoji: string) => addReaction(m.id, emoji)}
            onClose={() => setEmojiPickerOpen(null)}
            search={emojiSearch}
            setSearch={setEmojiSearch}
          />
        )}
        <div
          style={{
            fontSize: "12px",
            color: "#94a3b8",
            marginTop: "8px",
            textAlign: m.isFromUser ? "right" : "left",
            display: "flex",
            alignItems: "center",
            justifyContent: m.isFromUser ? "flex-end" : "flex-start",
            gap: "4px",
          }}
        >
          <IonIcon icon={time} style={{ fontSize: "12px" }} />
          {m.timestamp.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    );
  };

  // Progress bar: count AI replies (excluding summaries) as questions, out of 10
  const [aiQuestionCount, setAiQuestionCount] = useState(0);

  // Update question count when messages change
  useEffect(() => {
    // Only count AI replies that are not summaries
    const count = messages.filter((m) => {
      if (m.isFromUser) return false;
      const content = m.content?.toLowerCase() || "";
      if (
        content.includes("summarize the following") ||
        content.includes("session summary") ||
        content.includes("summary unavailable")
      ) {
        return false;
      }
      return true;
    }).length;
    setAiQuestionCount(count > 10 ? 10 : count);
  }, [messages]);
  const progressValue = Math.min(aiQuestionCount / 10, 1);

  return (
    <IonPage
      style={{
        "--background": "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
        "--color": "#2d3748",
      }}
    >
      <IonHeader
        style={{
          "--background": "rgba(255, 255, 255, 0.95)",
          backdropFilter: "blur(20px)",
        }}
      >
        <IonToolbar
          style={{ "--background": "transparent", "--color": "#2d3748" }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "8px 16px",
            }}
          >
            <IonAvatar
              style={{
                width: "40px",
                height: "40px",
                background: `linear-gradient(135deg, ${getPersonalityColor()} 0%, #667eea 100%)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IonIcon
                icon={sparkles}
                style={{
                  fontSize: "20px",
                  color: "white",
                }}
              />
            </IonAvatar>

            <div style={{ flex: 1 }}>
              <IonTitle
                style={{
                  color: colors.titleColor,
                  fontWeight: "600",
                  fontSize: "20px",
                  padding: 0,
                  margin: 0,
                }}
              >
                Journal with {appSettings.aiName}
              </IonTitle>
            </div>
          </div>
        </IonToolbar>
      </IonHeader>

      <IonContent
        ref={contentRef}
        scrollEvents={true}
        style={{
          "--background":
            "linear-gradient(135deg, #f8fafc 0%, #e2e8f0 50%, #ddd6fe 100%)",
          "--padding-top": "20px",
        }}
      >
        {/* User Profile Info */}
        {userProfile.userName && (
          <div
            style={{
              padding: "12px 20px",
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              justifyContent: "center",
              marginBottom: "20px",
            }}
          >
            <IonChip
              style={{
                "--background": "rgba(255, 255, 255, 0.9)",
                "--color": "#374151",
                border: "1px solid rgba(255, 255, 255, 0.8)",
                borderRadius: "20px",
                padding: "8px 16px",
                boxShadow: "0 4px 12px rgba(102, 126, 234, 0.15)",
                backdropFilter: "blur(20px)",
              }}
            >
              <IonIcon
                icon={person}
                style={{ marginRight: "6px", color: "#667eea" }}
              />
              <IonLabel style={{ fontWeight: "500" }}>
                {userProfile.userName}
              </IonLabel>
            </IonChip>

            {userProfile.currentMood && (
              <IonChip
                style={{
                  "--background": "rgba(255, 255, 255, 0.9)",
                  "--color": "#8b5cf6",
                  border: "1px solid rgba(139, 92, 246, 0.2)",
                  borderRadius: "20px",
                  padding: "8px 16px",
                  boxShadow: "0 4px 12px rgba(139, 92, 246, 0.15)",
                  backdropFilter: "blur(20px)",
                }}
              >
                <IonIcon icon={heart} style={{ marginRight: "6px" }} />
                <IonLabel style={{ fontWeight: "500" }}>
                  {userProfile.currentMood}
                </IonLabel>
              </IonChip>
            )}

            {userProfile.relationshipLevel !== "new" && (
              <IonChip
                style={{
                  "--background": "rgba(255, 255, 255, 0.9)",
                  "--color": getRelationshipBadge().color,
                  border: `1px solid ${getRelationshipBadge().color}40`,
                  borderRadius: "20px",
                  padding: "8px 16px",
                  boxShadow: "0 4px 12px rgba(16, 185, 129, 0.15)",
                  backdropFilter: "blur(20px)",
                }}
              >
                <IonIcon
                  icon={getRelationshipBadge().icon}
                  style={{ marginRight: "6px" }}
                />
                <IonLabel style={{ fontWeight: "500" }}>
                  {getRelationshipBadge().text}
                </IonLabel>
              </IonChip>
            )}
          </div>
        )}

        {/* Messages */}
        <div
          style={{
            padding: "0 20px",
            paddingBottom: "140px",
            maxWidth: "800px",
            margin: "0 auto",
            minHeight: "calc(100vh - 200px)",
          }}
        >
          {messages.map((m) => renderMessage(m))}

          {/* Typing Indicator */}
          {isTyping && (
            <div style={getMessageStyle({ isFromUser: false } as JournalMessage)}>
              <div
                style={{
                  ...getMessageContentStyle({
                    isFromUser: false,
                    messageType: "text",
                  } as JournalMessage),
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  minHeight: "56px",
                }}
              >
                <IonAvatar
                  style={{
                    width: "32px",
                    height: "32px",
                    background: `linear-gradient(135deg, ${getPersonalityColor()} 0%, #667eea 100%)`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <IonIcon
                    icon={sparkles}
                    style={{
                      fontSize: "16px",
                      color: "white",
                    }}
                  />
                </IonAvatar>

                <div
                  style={{ display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <IonSpinner
                    name="dots"
                    style={{
                      "--color": getPersonalityColor(),
                      width: "24px",
                      height: "24px",
                    }}
                  />
                  <IonText
                    style={{
                      color: getPersonalityColor(),
                      fontSize: "14px",
                      fontWeight: "500",
                    }}
                  >
                    {appSettings.aiName} is thinking...
                  </IonText>
                </div>
              </div>
            </div>
          )}
        </div>
      </IonContent>
      {/* Enhanced Input Area */}
      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          background: "rgba(255, 255, 255, 0.95)",
          backdropFilter: "blur(30px)",
          borderTop: "1px solid rgba(255, 255, 255, 0.8)",
          padding: "20px",
          zIndex: 1000,
          boxShadow: "0 -8px 32px rgba(102, 126, 234, 0.15)",
        }}
      >
        <div
          style={{
            maxWidth: "800px",
            margin: "0 auto",
          }}
        >
          <IonItem
            style={{
              "--border-radius": "28px",
              "--background": "rgba(248, 250, 252, 0.95)",
              "--color": "#2d3748",
              border: "2px solid rgba(255, 255, 255, 0.8)",
              boxShadow: "0 8px 32px rgba(102, 126, 234, 0.1)",
              "--padding-start": "20px",
              "--padding-end": "12px",
              "--min-height": "56px",
              backdropFilter: "blur(20px)",
            }}
          >
            <IonTextarea
              value={input}
              onIonInput={(e) => setInput(e.detail.value!)}
              placeholder="Share your thoughts and feelings..."
              autoGrow
              rows={1}
              maxlength={500}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              style={{
                "--color": "#2d3748",
                "--placeholder-color": "#94a3b8",
                fontSize: "16px",
                lineHeight: "1.5",
                padding: "8px 0",
              }}
            />

            {appSettings.enableSpeechToText && (
              <IonButton
                fill="clear"
                onClick={toggleRecording}
                style={{
                  "--color": isRecording ? "#ef4444" : getPersonalityColor(),
                  margin: "0 8px",
                  "--border-radius": "50%",
                  width: "44px",
                  height: "44px",
                  "--background": isRecording
                    ? "rgba(239, 68, 68, 0.1)"
                    : `${getPersonalityColor()}20`,
                }}
              >
                <IonIcon
                  icon={isRecording ? micOff : mic}
                  style={{ fontSize: "20px" }}
                />
              </IonButton>
            )}

            <IonButton
              onClick={sendMessage}
              disabled={!input.trim() || isTyping}
              style={{
                "--background":
                  input.trim() && !isTyping
                    ? `linear-gradient(135deg, ${getPersonalityColor()} 0%, #667eea 100%)`
                    : "rgba(148, 163, 184, 0.3)",
                "--color":
                  input.trim() && !isTyping ? "white" : "#94a3b8",
                "--border-radius": "50%",
                width: "44px",
                height: "44px",
                margin: "0",
                transition: "all 0.3s ease",
                boxShadow:
                  input.trim() && !isTyping
                    ? `0 4px 16px ${getPersonalityColor()}40`
                    : "none",
              }}
            >
              <IonIcon icon={send} style={{ fontSize: "20px" }} />
            </IonButton>
          </IonItem>
          
          {/* Action buttons row */}
          <div style={{ display: "flex", gap: "10px", margin: "16px 0 0 0", justifyContent: "center" }}>
            <IonButton
              color="tertiary"
              onClick={summarizeSession}
              disabled={isTyping || messages.length === 0 || sessionEnded}
              size="small"
              fill="outline"
              style={{
                "--border-radius": "20px",
                "--background": "rgba(255, 255, 255, 0.8)",
                backdropFilter: "blur(10px)",
              }}
            >
              End Session
            </IonButton>
            <IonButton
              color="primary"
              onClick={newTopic}
              disabled={isTyping}
              size="small"
              fill="outline"
              style={{
                "--border-radius": "20px",
                "--background": "rgba(255, 255, 255, 0.8)",
                backdropFilter: "blur(10px)",
              }}
            >
              New Topic
            </IonButton>
            <IonButton
              color="medium"
              onClick={downloadJournal}
              disabled={messages.length === 0}
              size="small"
              fill="outline"
              style={{
                "--border-radius": "20px",
                "--background": "rgba(255, 255, 255, 0.8)",
                backdropFilter: "blur(10px)",
              }}
            >
              <IonIcon icon={download} />
            </IonButton>
          </div>
          
          <div style={{ margin: "12px 0 0 0", textAlign: "center" }}>
            <IonText color="medium" style={{ fontSize: 14 }}>
              Conversation Depth: {aiQuestionCount} / 10
            </IonText>
            <IonProgressBar 
              value={progressValue} 
              color="primary" 
              style={{ 
                borderRadius: 8, 
                marginTop: 4, 
                "--background": "rgba(255, 255, 255, 0.5)",
                "--progress-background": getPersonalityColor()
              }} 
            />
          </div>
        </div>
      </div>
      {/* Toast */}
      <IonToast
        isOpen={!!showToast}
        message={showToast}
        duration={2000}
        onDidDismiss={() => setShowToast("")}
        style={{
          "--background": "rgba(45, 55, 72, 0.95)",
          "--color": "white",
          "--border-radius": "12px",
        }}
      />
    </IonPage>
  );
};

export default JournalManager;