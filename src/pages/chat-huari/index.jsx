import { useState, useRef, useEffect, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    RiSendPlane2Fill,
    RiRefreshLine,
    RiFileCopyLine,
    RiCheckLine,
    RiHistoryLine,
    RiDeleteBinLine,
    RiCloseLine,
} from "react-icons/ri";
import logoHuari from "../../assets/images/logo-huari.svg";
import { chatService } from "../../services/chat-service";
import { getAuthToken } from "../../services/api";
import { useToast } from "../../context/useToast";
import "./style.css";

const CHAT_STORAGE_KEY = "huari_chat_history";

const PRESET_QUESTIONS = [
    {
        text: "Quais os gastos permitidos pela Cota Parlamentar (CEAP) e seus limites?",
        category: "Gastos Públicos",
    },
    {
        text: "Como funciona o rito de tramitação e aprovação de uma PEC no Congresso?",
        category: "Processo Legislativo",
    },
    {
        text: "Como funciona o cálculo do Quociente Eleitoral nas eleições proporcionais?",
        category: "Sistema Eleitoral",
    },
    {
        text: "Como consultar notas fiscais de reembolso parlamentar e processos no TCU?",
        category: "Fiscalização",
    },
];

const INITIAL_MESSAGES = [
    {
        id: "msg-welcome",
        sender: "huari",
        timestamp: "Agora",
        text: "Olá. Posso ajudar a consultar regras da **Cota Parlamentar (CEAP)**, traduzir projetos de lei em tramitação ou explicar o funcionamento do orçamento e do processo legislativo.",
    },
];

function renderInlineBold(text) {
    if (!text) return null;
    const parts = String(text).split(/(\*\*.*?\*\*)/g);
    return parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return <strong key={idx}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
}

function renderFormattedMessage(text) {
    return String(text || "")
        .split("\n\n")
        .map((paragraph, idx) => {
            if (paragraph.startsWith("> ")) {
                const rawQuote = paragraph.replace(/^>\s*/, "");
                return (
                    <blockquote key={idx} className="bubble-quote">
                        {renderInlineBold(rawQuote)}
                    </blockquote>
                );
            }

            const lines = paragraph
                .split("\n")
                .map((line) => line.replace(/^(\*|-|•|\d+\.)\s+/, "").trim())
                .filter(Boolean);

            if (lines.length > 1) {
                return (
                    <div key={idx} className="bubble-editorial-group">
                        {lines.map((cleanItem, itemIdx) => (
                            <p key={itemIdx} className="bubble-editorial-item">
                                {renderInlineBold(cleanItem)}
                            </p>
                        ))}
                    </div>
                );
            }

            const singleClean = paragraph.replace(/^(\*|-|•|\d+\.)\s+/, "");
            return <p key={idx}>{renderInlineBold(singleClean)}</p>;
        });
}

export default function ChatHuari() {
    const location = useLocation();
    const navigate = useNavigate();
    const toast = useToast();

    const [messages, setMessages] = useState(() => {
        try {
            const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    return parsed;
                }
            }
        } catch (e) {
            console.error("Failed to restore chat history from sessionStorage", e);
        }
        return INITIAL_MESSAGES;
    });

    const [inputPrompt, setInputPrompt] = useState("");
    const [isTyping, setIsTyping] = useState(false);
    const [copiedId, setCopiedId] = useState(null);
    const [lessonContext, setLessonContext] = useState(
        () => location.state?.lessonContext || ""
    );
    const [dynamicTopics, setDynamicTopics] = useState([]);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [savedHistory, setSavedHistory] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    const messagesEndRef = useRef(null);
    const hasHandledInitialPrompt = useRef(false);
    const isAuthenticated = Boolean(getAuthToken());

    useEffect(() => {
        try {
            sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
        } catch (e) {
            console.error("Failed to persist chat history to sessionStorage", e);
        }
    }, [messages]);

    const loadSavedHistory = useCallback(async () => {
        if (!getAuthToken()) return;
        setLoadingHistory(true);
        try {
            const items = await chatService.getHistory(0, 20);
            setSavedHistory(Array.isArray(items) ? items : []);
        } catch {
            // Mantém histórico atual em caso de falha silenciosa
        } finally {
            setLoadingHistory(false);
        }
    }, []);

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let active = true;
        chatService
            .getHistory(0, 20)
            .then((items) => {
                if (active) {
                    setSavedHistory(Array.isArray(items) ? items : []);
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [isAuthenticated]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, isTyping]);

    const handleSendMessage = useCallback(
        async (textToSend, contextOverride) => {
            const query = (textToSend || inputPrompt).trim();
            if (!query) return;

            const activeContext =
                contextOverride !== undefined ? contextOverride : lessonContext;

            const userMessage = {
                id: `usr-${Date.now()}`,
                sender: "user",
                timestamp: new Date().toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                }),
                text: query,
            };

            const history = messages
                .filter((m) => m.id !== "msg-welcome")
                .map((m) => ({
                    role: m.sender === "user" ? "user" : "assistant",
                    content: m.text,
                }));

            setMessages((prev) => [...prev, userMessage]);
            setInputPrompt("");
            setIsTyping(true);

            try {
                const result = await chatService.sendMessage(query, history, {
                    lessonContext: activeContext || undefined,
                });
                const aiMessage = {
                    id: result.id ? `ai-${result.id}` : `ai-${Date.now()}`,
                    historyId: result.id || null,
                    sender: "huari",
                    timestamp: new Date().toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                    }),
                    text: result.response,
                };
                setMessages((prev) => [...prev, aiMessage]);
                if (
                    Array.isArray(result.suggestedTopics) &&
                    result.suggestedTopics.length > 0
                ) {
                    setDynamicTopics(result.suggestedTopics);
                }
                if (getAuthToken()) {
                    loadSavedHistory();
                }
            } catch (err) {
                const errorMessage = {
                    id: `err-${Date.now()}`,
                    sender: "huari",
                    timestamp: new Date().toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                    }),
                    text: `Não foi possível concluir a consulta: ${
                        err.message || "Verifique sua conexão e tente novamente."
                    }`,
                };
                setMessages((prev) => [...prev, errorMessage]);
            } finally {
                setIsTyping(false);
            }
        },
        [inputPrompt, messages, lessonContext, loadSavedHistory]
    );

    useEffect(() => {
        if (location.state?.initialPrompt && !hasHandledInitialPrompt.current) {
            hasHandledInitialPrompt.current = true;
            const prompt = location.state.initialPrompt;
            const ctx = location.state.lessonContext || "";
            navigate(location.pathname, { replace: true, state: {} });
            Promise.resolve().then(() => {
                if (ctx) setLessonContext(ctx);
                handleSendMessage(prompt, ctx);
            });
        }
    }, [location.state, location.pathname, navigate, handleSendMessage]);

    const handleClearChat = () => {
        setMessages(INITIAL_MESSAGES);
        setDynamicTopics([]);
        setLessonContext("");
        try {
            sessionStorage.removeItem(CHAT_STORAGE_KEY);
        } catch (e) {
            console.error("Failed to clear chat history", e);
        }
        toast?.info?.("Conversa reiniciada.");
    };

    const handleSelectHistoryItem = (item) => {
        if (!item) return;
        const timeLabel = item.queriedAt
            ? new Date(item.queriedAt).toLocaleDateString("pt-BR")
            : "Salvo";
        setMessages([
            INITIAL_MESSAGES[0],
            {
                id: `hist-usr-${item.id}`,
                sender: "user",
                timestamp: timeLabel,
                text: item.question,
            },
            {
                id: `hist-ai-${item.id}`,
                historyId: item.id,
                sender: "huari",
                timestamp: timeLabel,
                text: item.answer,
            },
        ]);
        setHistoryOpen(false);
    };

    const handleDeleteHistoryItem = async (id) => {
        try {
            await chatService.deleteHistory(id);
            setSavedHistory((prev) => prev.filter((item) => item.id !== id));
            toast?.info?.("Registro removido do histórico.");
        } catch (err) {
            toast?.error?.(err?.message || "Não foi possível remover este registro.");
        }
    };

    const handleCopyAnalysis = async (id, text) => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const textArea = document.createElement("textarea");
                textArea.value = text;
                textArea.style.position = "fixed";
                textArea.style.opacity = "0";
                document.body.appendChild(textArea);
                textArea.select();
                document.execCommand("copy");
                document.body.removeChild(textArea);
            }
            setCopiedId(id);
            setTimeout(() => setCopiedId(null), 2000);
        } catch {
            toast?.error?.("Não foi possível copiar o texto.");
        }
    };

    return (
        <div className="chat-page-container">
            <header className="chat-header">
                <div className="chat-header-left">
                    <div className="chat-agent-avatar">
                        <img src={logoHuari} alt="Huari" />
                    </div>
                    <div className="chat-agent-meta">
                        <h1>Huari IA</h1>
                        <p>Consultas sobre gastos parlamentares, projetos de lei e orçamento</p>
                    </div>
                </div>

                <div className="chat-header-actions">
                    {isAuthenticated && (
                        <button
                            type="button"
                            className={`chat-header-btn ${historyOpen ? "is-active" : ""}`}
                            onClick={() => {
                                setHistoryOpen((prev) => !prev);
                                if (!historyOpen) loadSavedHistory();
                            }}
                        >
                            <RiHistoryLine size={17} aria-hidden="true" />
                            <span>Histórico ({savedHistory.length})</span>
                        </button>
                    )}

                    <button
                        type="button"
                        className="chat-header-btn"
                        onClick={handleClearChat}
                        title="Reiniciar conversa"
                    >
                        <RiRefreshLine size={17} aria-hidden="true" />
                        <span>Nova conversa</span>
                    </button>
                </div>
            </header>

            {historyOpen && (
                <aside className="chat-history-panel" aria-label="Histórico de consultas salvas">
                    <div className="chat-history-panel-header">
                        <strong>Consultas anteriores</strong>
                        <button
                            type="button"
                            className="chat-history-close-btn"
                            onClick={() => setHistoryOpen(false)}
                            aria-label="Fechar histórico"
                        >
                            <RiCloseLine size={18} />
                        </button>
                    </div>

                    {loadingHistory ? (
                        <p className="chat-history-empty">Carregando histórico...</p>
                    ) : savedHistory.length === 0 ? (
                        <p className="chat-history-empty">
                            Nenhuma pergunta salva na sua conta até o momento.
                        </p>
                    ) : (
                        <div className="chat-history-list">
                            {savedHistory.map((item) => (
                                <div key={item.id} className="chat-history-item">
                                    <button
                                        type="button"
                                        className="chat-history-select-btn"
                                        onClick={() => handleSelectHistoryItem(item)}
                                    >
                                        <span className="chat-history-question">
                                            {item.question}
                                        </span>
                                        {item.queriedAt && (
                                            <span className="chat-history-date tabular-nums">
                                                {new Date(item.queriedAt).toLocaleDateString("pt-BR")}
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        className="chat-history-delete-btn"
                                        onClick={() => handleDeleteHistoryItem(item.id)}
                                        title="Remover consulta do histórico"
                                        aria-label="Remover consulta do histórico"
                                    >
                                        <RiDeleteBinLine size={15} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </aside>
            )}

            <div className="chat-body">
                {lessonContext && (
                    <div className="chat-context-bar">
                        <span>Contexto ativo: <strong>{lessonContext}</strong></span>
                        <button
                            type="button"
                            className="chat-context-clear"
                            onClick={() => setLessonContext("")}
                        >
                            Remover
                        </button>
                    </div>
                )}

                <div className="chat-messages-container">
                    {messages.map((msg) => {
                        const isHuari = msg.sender === "huari";

                        return (
                            <div
                                key={msg.id}
                                className={`chat-bubble-row ${isHuari ? "bubble-huari" : "bubble-user"}`}
                            >
                                <div className="bubble-content-box">
                                    <div className="bubble-meta">
                                        <span className="bubble-sender-name">
                                            {isHuari ? "Huari" : "Você"}
                                        </span>
                                        <span className="bubble-time">{msg.timestamp}</span>
                                    </div>

                                    <div className="bubble-text">
                                        {renderFormattedMessage(msg.text)}
                                    </div>

                                    {isHuari && msg.id !== "msg-welcome" && (
                                        <div className="bubble-actions">
                                            <button
                                                type="button"
                                                className={`bubble-action-btn ${copiedId === msg.id ? "is-copied" : ""}`}
                                                onClick={() => handleCopyAnalysis(msg.id, msg.text)}
                                            >
                                                {copiedId === msg.id ? (
                                                    <>
                                                        <RiCheckLine size={14} aria-hidden="true" />
                                                        <span>Copiado</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <RiFileCopyLine size={14} aria-hidden="true" />
                                                        <span>Copiar texto</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    {isTyping && (
                        <div className="chat-bubble-row bubble-huari">
                            <div
                                className="bubble-content-box typing-indicator-box"
                                aria-label="Redigindo resposta"
                            >
                                <span className="typing-dot" />
                                <span className="typing-dot" />
                                <span className="typing-dot" />
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                {messages.length <= 1 && (
                    <div className="chat-suggestions-section">
                        <div className="suggestions-grid">
                            {PRESET_QUESTIONS.map((preset, index) => (
                                <button
                                    key={index}
                                    type="button"
                                    className="suggestion-card"
                                    onClick={() => handleSendMessage(preset.text)}
                                >
                                    <span className="suggestion-category">{preset.category}</span>
                                    <p className="suggestion-text">{preset.text}</p>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {dynamicTopics.length > 0 && !isTyping && (
                    <div className="chat-dynamic-topics">
                        {dynamicTopics.map((topic, idx) => (
                            <button
                                key={idx}
                                type="button"
                                className="chat-chip-btn"
                                onClick={() => handleSendMessage(topic)}
                            >
                                {topic}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="chat-input-bar">
                <form
                    className="chat-input-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleSendMessage();
                    }}
                >
                    <input
                        type="text"
                        className="chat-text-input"
                        placeholder="Pergunte sobre parlamentares, despesas da CEAP ou projetos de lei..."
                        value={inputPrompt}
                        onChange={(e) => setInputPrompt(e.target.value)}
                        disabled={isTyping}
                        aria-label="Mensagem para Huari IA"
                    />

                    <button
                        type="submit"
                        className="chat-send-btn"
                        disabled={!inputPrompt.trim() || isTyping}
                        aria-label="Enviar mensagem"
                    >
                        <RiSendPlane2Fill size={18} aria-hidden="true" />
                        <span>Enviar</span>
                    </button>
                </form>
            </div>
        </div>
    );
}
