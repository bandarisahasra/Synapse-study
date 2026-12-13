
"use client";

import { useState, useEffect, useRef } from "react";
import { UserProfile, UserButton } from "@clerk/nextjs";
import type { ChangeEvent, FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  BookOpen,
  FolderOpen,
  MessageSquare,
  Settings,
  Upload,
  Plus,
  ArrowUpRight,
  Sparkles,
  X,
  FileText,
  Trash2,
  ChevronLeft,
  Eye,
  Send,
  Bot,
  GraduationCap,
  RotateCcw,
  BarChart3,
  RefreshCw,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock3,
  ChevronRight,
} from "lucide-react";

type Collection = {
  id: string;
  name: string;
};

type Document = {
  id: string;
  name: string;
  collection: string;
  collectionId: string;
  fileUrl: string | null;
};
type ProcessingStatus = "processing" | "ready" | "failed";

type ChatSource = {
  pageNumber: number | null;
  similarity: number;
  content: string;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
};

type QuizQuestion = {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  pageNumber?: number | null;
};

type SavedQuiz = {
  id: string;
  title: string;
  questions: QuizQuestion[];
  createdAt?: string | null;
};

type SavedFlashcard = {
  id: string;
  question: string;
  answer: string;
  createdAt?: string | null;
};

type StudyTask = {
  id: string;
  title: string;
  description: string | null;
  dueDate: string;
  priority: "low" | "medium" | "high";
  estimatedMinutes: number;
  isCompleted: boolean;
  collectionId: string | null;
  collectionName?: string | null;
};

type DailyGoal = {
  id?: string;
  goalDate: string;
  targetMinutes: number;
};

type QuizHistoryQuestion = {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation?: string;
};

type QuizHistoryEntry = {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  documentId: string;
  documentName: string;
  collectionName: string;
  score: number;
  totalQuestions: number;
  answers: Record<string, number>;
  questions: QuizHistoryQuestion[];
  completedAt: string | null;
};

// Render Markdown and mathematical expressions in AI responses.
function MarkdownContent({
  content,
  onPageCitation,
}: {
  content: string;
  onPageCitation: (pageNumber: number) => void;
}) {
  // Turn citations such as [Page 7] into clickable PDF page links.
  const contentWithPageLinks = content.replace(
    /\[Page\s+(\d+)\]/g,
    (_match, pageNumber) => `[Page ${pageNumber}](#pdf-page-${pageNumber})`
  );

  return (
    <div className="break-words [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-5 mb-2 text-lg font-bold text-white">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-base font-semibold text-white">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1 text-sm font-semibold text-violet-300">{children}</h3>
          ),
          p: ({ children }) => (
            <p className="my-2 leading-7">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="my-2 ml-5 list-disc space-y-1.5 marker:text-violet-400">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 ml-5 list-decimal space-y-1.5 marker:text-violet-400">{children}</ol>
          ),
          li: ({ children }) => <li className="pl-1">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-white">{children}</strong>
          ),
          code: ({ children }) => (
            <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-xs text-violet-300">{children}</code>
          ),
          pre: ({ children }) => (
            <pre className="my-3 overflow-x-auto rounded-lg border border-white/10 bg-black/40 p-4 text-xs leading-6 text-violet-200">{children}</pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-violet-400/60 pl-4 text-slate-300">{children}</blockquote>
          ),
          a: ({ children, href }) => {
            const pageMatch = href?.match(/^#pdf-page-(\d+)$/);

            if (pageMatch) {
              const pageNumber = Number(pageMatch[1]);

              return (
                <button
                  type="button"
                  onClick={() => onPageCitation(pageNumber)}
                  className="inline text-violet-300 underline underline-offset-2 hover:text-violet-200"
                >
                  {children}
                </button>
              );
            }

            return (
              <a href={href} target="_blank" rel="noreferrer" className="text-violet-300 underline underline-offset-2">
                {children}
              </a>
            );
          },
        }}
      >
        {contentWithPageLinks}
      </ReactMarkdown>
    </div>
  );
}

export default function Dashboard() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);

  const [showModal, setShowModal] = useState(false);
  const [showUpload, setShowUpload] = useState(false);

  const [collectionName, setCollectionName] = useState("");
  const [selectedCollection, setSelectedCollection] = useState("");

  const [activeCollection, setActiveCollection] = useState<string | null>(
    null
  );
  const [showCollections, setShowCollections] = useState(false);
  const [processingStatuses, setProcessingStatuses] = useState<Record<string, ProcessingStatus>>({});

  const [isLoaded, setIsLoaded] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const [previewUrl, setPreviewUrl] = useState("");
  const [previewName, setPreviewName] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const [loadingPdf, setLoadingPdf] = useState<string | null>(null);

  const [aiDocument, setAiDocument] = useState<Document | null>(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [chatHistoryLoading, setChatHistoryLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const [showQuiz, setShowQuiz] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState("");
  const [savedQuizzes, setSavedQuizzes] = useState<SavedQuiz[]>([]);
  const [activeQuiz, setActiveQuiz] = useState<SavedQuiz | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const [showFlashcards, setShowFlashcards] = useState(false);
  const [flashcardsLoading, setFlashcardsLoading] = useState(false);
  const [flashcardsError, setFlashcardsError] = useState("");
  const [savedFlashcards, setSavedFlashcards] = useState<SavedFlashcard[]>([]);
  const [activeFlashcards, setActiveFlashcards] = useState<SavedFlashcard[]>([]);
  const [activeFlashcardIndex, setActiveFlashcardIndex] = useState(0);
  const [flashcardFlipped, setFlashcardFlipped] = useState(false);

  const [showProgress, setShowProgress] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analytics, setAnalytics] = useState<{
    activity: { date: string; documents: number; quizzes: number; flashcards: number }[];
    performance: { date: string; title: string; score: number }[];
    subjects: { collectionId: string; name: string; documents: number; quizAttempts: number; flashcardReviews: number }[];
    streak: { current: number; longest: number; totalActiveDays: number; activeDates: string[] };
  } | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [progress, setProgress] = useState<{
    totalDocuments: number;
    totalQuizzes: number;
    totalQuizAttempts: number;
    averageQuizScore: number;
    totalCorrectAnswers: number;
    totalQuestionsAttempted: number;
    totalFlashcardReviews: number;
    knownFlashcardAnswers: number;
    overallActivity: number;
  } | null>(null);
  const [quizHistory, setQuizHistory] = useState<QuizHistoryEntry[]>([]);
  const [quizHistoryLoading, setQuizHistoryLoading] = useState(false);
  const [quizHistoryError, setQuizHistoryError] = useState("");
  const [selectedHistoryAttempt, setSelectedHistoryAttempt] = useState<QuizHistoryEntry | null>(null);
  const [showPlanner, setShowPlanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [plannerLoading, setPlannerLoading] = useState(false);
  const [plannerError, setPlannerError] = useState("");
  const [studyTasks, setStudyTasks] = useState<StudyTask[]>([]);
  const [dailyGoal, setDailyGoal] = useState(60);
  const [goalSaving, setGoalSaving] = useState(false);
  const [selectedPlannerDate, setSelectedPlannerDate] = useState(
    new Date().toLocaleDateString("en-CA")
  );
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskCollectionId, setTaskCollectionId] = useState("");
  const [taskDueDate, setTaskDueDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high">("medium");
  const [taskMinutes, setTaskMinutes] = useState(30);
  const [taskSaving, setTaskSaving] = useState(false);

  const [quizSaving, setQuizSaving] = useState(false);
  const [flashcardReviewSaving, setFlashcardReviewSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Load collections and documents from the database
  useEffect(() => {
    async function loadDashboardData() {
      try {
        const [collectionsResponse, documentsResponse] =
          await Promise.all([
            fetch("/api/collections"),
            fetch("/api/documents"),
          ]);

        const collectionsData = await collectionsResponse.json();
        const documentsData = await documentsResponse.json();

        if (!collectionsResponse.ok) {
          throw new Error(
            collectionsData.error || "Failed to load collections"
          );
        }

        if (!documentsResponse.ok) {
          throw new Error(
            documentsData.error || "Failed to load documents"
          );
        }

        setCollections(
          Array.isArray(collectionsData.collections)
            ? collectionsData.collections.map(
                (collection: { id: string; name: string }) => ({
                  id: collection.id,
                  name: collection.name,
                })
              )
            : []
        );

        setDocuments(
          Array.isArray(documentsData.documents)
            ? documentsData.documents.map(
                (doc: {
                  id: string;
                  name: string;
                  collection: string;
                  collectionId: string;
                  fileUrl: string | null;
                }) => ({
                  id: doc.id,
                  name: doc.name,
                  collection: doc.collection,
                  collectionId: doc.collectionId,
                  fileUrl: doc.fileUrl,
                })
              )
            : []
        );
      } catch (error) {
        console.error("Dashboard loading error:", error);
      } finally {
        setIsLoaded(true);
      }
    }

    loadDashboardData();
  }, []);

  // Scroll to the latest AI message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, aiLoading]);

  // Clean up the PDF preview URL
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function getDocumentCount(name: string) {
    return documents.filter((doc) => doc.collection === name).length;
  }

  // Create a collection in Supabase
  async function createCollection() {
    const name = collectionName.trim();

    if (!name) return;

    if (
      collections.some(
        (collection) =>
          collection.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      alert("Collection already exists!");
      return;
    }

    try {
      const response = await fetch("/api/collections", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create collection");
      }

      setCollections((prev) => [...prev, data.collection]);
      setCollectionName("");
      setShowModal(false);
    } catch (error) {
      console.error("Create collection error:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Something went wrong"
      );
    }
  }

  function openUpload() {
    setSelectedCollection("");
    setUploadError("");
    setShowUpload(true);
  }

  // Upload PDFs to Supabase Storage and save document records
  async function uploadDocuments(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);

    if (!selectedCollection) {
      setUploadError("Please select a collection first.");
      event.target.value = "";
      return;
    }

    const pdfFiles = files.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (pdfFiles.length === 0) {
      setUploadError("Please select valid PDF files.");
      event.target.value = "";
      return;
    }

    const collection = collections.find(
      (item) => item.id === selectedCollection
    );

    if (!collection) {
      setUploadError("Selected collection could not be found.");
      event.target.value = "";
      return;
    }

    try {
      setUploadError("");

      for (const file of pdfFiles) {
        const formData = new FormData();

        formData.append("file", file);
        formData.append("collectionId", selectedCollection);

        const response = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || `Failed to upload ${file.name}`);
        }

        const uploadedDocument = data.document;

        if (!uploadedDocument?.id) {
          throw new Error("Upload succeeded but document data was missing.");
        }

        const newDocument: Document = {
          id: uploadedDocument.id,
          name: uploadedDocument.name || file.name,
          collection: collection.name,
          collectionId: uploadedDocument.collectionId || selectedCollection,
          fileUrl: uploadedDocument.fileUrl || null,
        };

        setDocuments((prev) => [...prev, newDocument]);
        setProcessingStatuses((prev) => ({ ...prev, [newDocument.id]: "processing" }));

        try {
          const processResponse = await fetch("/api/documents/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ documentId: newDocument.id }),
          });
          const processData = await processResponse.json().catch(() => ({}));
          if (!processResponse.ok) {
            throw new Error(processData.error || "PDF processing failed.");
          }
          setProcessingStatuses((prev) => ({ ...prev, [newDocument.id]: "ready" }));
        } catch (processingError) {
          console.error("Automatic PDF processing error:", processingError);
          setProcessingStatuses((prev) => ({ ...prev, [newDocument.id]: "failed" }));
        }
      }

      setShowUpload(false);
      setUploadError("");
    } catch (error) {
      console.error("PDF upload error:", error);

      setUploadError(
        error instanceof Error
          ? error.message
          : "Unable to upload PDF files."
      );
    } finally {
      event.target.value = "";
    }
  }

  async function retryDocumentProcessing(documentId: string) {
    setProcessingStatuses((prev) => ({ ...prev, [documentId]: "processing" }));
    try {
      const response = await fetch("/api/documents/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "PDF processing failed.");
      setProcessingStatuses((prev) => ({ ...prev, [documentId]: "ready" }));
    } catch (error) {
      console.error("PDF processing retry error:", error);
      setProcessingStatuses((prev) => ({ ...prev, [documentId]: "failed" }));
      alert(error instanceof Error ? error.message : "Unable to process this PDF.");
    }
  }

  // Get a secure signed URL and open the PDF
  async function openPdf(doc: Document, pageNumber = 1) {
    try {
      setLoadingPdf(doc.id);

      const urlResponse = await fetch(
        `/api/documents/file?id=${encodeURIComponent(doc.id)}`
      );

      const urlData = await urlResponse.json();

      if (!urlResponse.ok || !urlData.signedUrl) {
        throw new Error(urlData.error || "Unable to access this PDF.");
      }

      const pdfResponse = await fetch(urlData.signedUrl);

      if (!pdfResponse.ok) {
        throw new Error("Unable to download the PDF.");
      }

      const pdfBlob = await pdfResponse.blob();

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      const objectUrl = URL.createObjectURL(pdfBlob);

      setPreviewName(doc.name);
      setPreviewPage(Math.max(1, pageNumber));
      setPreviewUrl(objectUrl);
    } catch (error) {
      console.error("PDF preview error:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Unable to open this PDF."
      );
    } finally {
      setLoadingPdf(null);
    }
  }

  function closePreview() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setPreviewUrl("");
    setPreviewName("");
    setPreviewPage(1);
  }

  // Move a document to another collection in the database
  async function moveDocument(id: string, newCollectionId: string) {
    const targetCollection = collections.find(
      (collection) => collection.id === newCollectionId
    );

    if (!targetCollection) return;

    try {
      const response = await fetch("/api/documents", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          documentId: id,
          collectionId: newCollectionId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to move document");
      }

      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === id
            ? {
                ...doc,
                collection: targetCollection.name,
                collectionId: targetCollection.id,
              }
            : doc
        )
      );
    } catch (error) {
      console.error("Move document error:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Unable to move document."
      );
    }
  }

  // Delete a document from Supabase Storage and the database
  async function deleteDocument(id: string) {
    if (!confirm("Delete this document permanently?")) return;

    try {
      const response = await fetch(
        `/api/documents?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to delete document");
      }

      setDocuments((prev) => prev.filter((doc) => doc.id !== id));

      if (aiDocument?.id === id) {
        setAiDocument(null);
        setQuestion("");
        setMessages([]);
        setAiError("");
      }
    } catch (error) {
      console.error("Document deletion error:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Unable to delete document."
      );
    }
  }

  // Open the chat and load the saved conversation for this document.
  async function openAiChat(doc: Document) {
    setAiDocument(doc);
    setQuestion("");
    setMessages([]);
    setAiError("");
    setShowQuiz(false);
    setShowFlashcards(false);
    setActiveFlashcards([]);
    setActiveFlashcardIndex(0);
    setFlashcardFlipped(false);
    setFlashcardsError("");
    setActiveQuiz(null);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizError("");
    setSavedQuizzes([]);
    setSavedFlashcards([]);
    setChatHistoryLoading(true);

    try {
      const quizResponse = await fetch(
        `/api/quizzes?documentId=${encodeURIComponent(doc.id)}`,
        { cache: "no-store" }
      );
      const quizData = await quizResponse.json();
      if (quizResponse.ok && Array.isArray(quizData.quizzes)) {
        setSavedQuizzes(quizData.quizzes);
      }

      const flashcardsResponse = await fetch(
        `/api/flashcards?documentId=${encodeURIComponent(doc.id)}`,
        { cache: "no-store" }
      );
      const flashcardsData = await flashcardsResponse.json();
      if (flashcardsResponse.ok && Array.isArray(flashcardsData.flashcards)) {
        setSavedFlashcards(flashcardsData.flashcards);
      }

      const response = await fetch(
        `/api/chat?documentId=${encodeURIComponent(doc.id)}`,
        { cache: "no-store" }
      );
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to load the previous conversation.");
      }

      const savedMessages = Array.isArray(data.messages) ? data.messages : [];
      setMessages(
        savedMessages
          .filter(
            (message: { role?: string; content?: string }) =>
              (message.role === "user" || message.role === "assistant") &&
              typeof message.content === "string"
          )
          .map((message: { role: "user" | "assistant"; content: string }) => ({
            role: message.role,
            content: message.content,
          }))
      );
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : "Unable to load the previous conversation."
      );
    } finally {
      setChatHistoryLoading(false);
    }
  }

  async function loadProgress() {
    setProgressLoading(true);
    setProgressError("");
    setQuizHistoryLoading(true);
    setQuizHistoryError("");

    try {
      const [progressResponse, historyResponse] = await Promise.all([
        fetch("/api/progress", { cache: "no-store" }),
        fetch("/api/quiz-history", { cache: "no-store" }),
      ]);

      const [progressData, historyData] = await Promise.all([
        progressResponse.json(),
        historyResponse.json(),
      ]);

      if (!progressResponse.ok || !progressData.success || !progressData.progress) {
        throw new Error(progressData.error || "Unable to load study progress.");
      }

      setProgress(progressData.progress);

      if (!historyResponse.ok || !historyData.success) {
        throw new Error(historyData.message || historyData.error || "Unable to load quiz history.");
      }

      setQuizHistory(Array.isArray(historyData.history) ? historyData.history : []);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load study progress.";
      setProgressError(message);
      setQuizHistoryError(message);
    } finally {
      setProgressLoading(false);
      setQuizHistoryLoading(false);
    }
  }

  async function loadAnalytics() {
    setAnalyticsLoading(true);
    setAnalyticsError("");

    try {
      const response = await fetch("/api/analytics");
      const data = await response.json();

      if (!response.ok || !data.success || !data.analytics) {
        throw new Error(data.error || "Unable to load dashboard analytics.");
      }

      setAnalytics(data.analytics);
    } catch (error) {
      setAnalyticsError(
        error instanceof Error ? error.message : "Unable to load dashboard analytics."
      );
    } finally {
      setAnalyticsLoading(false);
    }
  }

  async function loadPlanner() {
    setPlannerLoading(true);
    setPlannerError("");
    try {
      const [tasksResponse, goalsResponse] = await Promise.all([
        fetch("/api/study-tasks", { cache: "no-store" }),
        fetch("/api/study-goals", { cache: "no-store" }),
      ]);
      const tasksData = await tasksResponse.json();
      const goalsData = await goalsResponse.json();
      if (!tasksResponse.ok || !tasksData.success) {
        throw new Error(tasksData.error || "Unable to load study tasks.");
      }
      if (!goalsResponse.ok || !goalsData.success) {
        throw new Error(goalsData.error || "Unable to load daily study goals.");
      }
      setStudyTasks(Array.isArray(tasksData.tasks) ? tasksData.tasks : []);
      const today = new Date().toLocaleDateString("en-CA");
      const todaysGoal = Array.isArray(goalsData.goals)
        ? goalsData.goals.find((goal: DailyGoal) => goal.goalDate === today)
        : null;
      setDailyGoal(todaysGoal?.targetMinutes ?? 60);
    } catch (error) {
      setPlannerError(error instanceof Error ? error.message : "Unable to load your planner.");
    } finally {
      setPlannerLoading(false);
    }
  }

  async function saveDailyGoal() {
    setGoalSaving(true);
    setPlannerError("");
    try {
      const response = await fetch("/api/study-goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goalDate: new Date().toLocaleDateString("en-CA"), targetMinutes: dailyGoal }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to save your daily goal.");
    } catch (error) {
      setPlannerError(error instanceof Error ? error.message : "Unable to save your daily goal.");
    } finally {
      setGoalSaving(false);
    }
  }

  async function createStudyTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskTitle.trim() || taskSaving) return;
    setTaskSaving(true);
    setPlannerError("");
    try {
      const response = await fetch("/api/study-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDescription.trim() || null,
          collectionId: taskCollectionId || null,
          dueDate: taskDueDate,
          priority: taskPriority,
          estimatedMinutes: taskMinutes,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to create the task.");
      setStudyTasks((previous) => [data.task, ...previous]);
      setTaskTitle("");
      setTaskDescription("");
      setTaskCollectionId("");
      setTaskPriority("medium");
      setTaskMinutes(30);
    } catch (error) {
      setPlannerError(error instanceof Error ? error.message : "Unable to create the task.");
    } finally {
      setTaskSaving(false);
    }
  }

  async function toggleStudyTask(task: StudyTask) {
    setPlannerError("");
    try {
      const response = await fetch("/api/study-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, id: task.id, isCompleted: !task.isCompleted }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to update the task.");
      setStudyTasks((previous) => previous.map((item) => item.id === task.id ? { ...item, isCompleted: !task.isCompleted } : item));
    } catch (error) {
      setPlannerError(error instanceof Error ? error.message : "Unable to update the task.");
    }
  }

  async function deleteStudyTask(taskId: string) {
    setPlannerError("");
    try {
      const response = await fetch(`/api/study-tasks?id=${encodeURIComponent(taskId)}&taskId=${encodeURIComponent(taskId)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to delete the task.");
      setStudyTasks((previous) => previous.filter((task) => task.id !== taskId));
    } catch (error) {
      setPlannerError(error instanceof Error ? error.message : "Unable to delete the task.");
    }
  }

  async function submitQuiz() {
    if (!activeQuiz || quizSaving) return;

    setQuizSaving(true);
    setQuizError("");

    try {
      const response = await fetch("/api/quiz-attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizId: activeQuiz.id,
          answers: Object.fromEntries(
            Object.entries(quizAnswers).map(([index, answer]) => [String(index), answer])
          ),
        }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to save your quiz result.");
      }

      setQuizSubmitted(true);
    } catch (error) {
      setQuizError(
        error instanceof Error ? error.message : "Unable to save your quiz result."
      );
    } finally {
      setQuizSaving(false);
    }
  }

  async function recordFlashcardReview(knewAnswer: boolean) {
    const currentCard = activeFlashcards[activeFlashcardIndex];
    if (!currentCard || flashcardReviewSaving) return;

    setFlashcardReviewSaving(true);
    setFlashcardsError("");

    try {
      const response = await fetch("/api/flashcard-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flashcardId: currentCard.id,
          knewAnswer,
        }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to save your flashcard review.");
      }

      if (activeFlashcardIndex < activeFlashcards.length - 1) {
        setActiveFlashcardIndex((index) => index + 1);
        setFlashcardFlipped(false);
      } else {
        setActiveFlashcards([]);
        setActiveFlashcardIndex(0);
        setFlashcardFlipped(false);
      }
    } catch (error) {
      setFlashcardsError(
        error instanceof Error ? error.message : "Unable to save your flashcard review."
      );
    } finally {
      setFlashcardReviewSaving(false);
    }
  }

  async function generateQuiz() {
    if (!aiDocument || quizLoading) return;

    setQuizLoading(true);
    setQuizError("");
    setActiveQuiz(null);
    setQuizAnswers({});
    setQuizSubmitted(false);

    try {
      const response = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: aiDocument.id, questionCount: 10 }),
      });
      const data = await response.json();

      if (!response.ok || !data.success || !data.quiz) {
        throw new Error(data.error || "Unable to generate a quiz.");
      }

      const generatedQuiz = data.quiz as SavedQuiz;
      if (!Array.isArray(generatedQuiz.questions) || generatedQuiz.questions.length === 0) {
        throw new Error("The quiz was generated, but no questions were returned.");
      }

      setActiveQuiz(generatedQuiz);
      setSavedQuizzes((previous) => [
        generatedQuiz,
        ...previous.filter((quiz) => quiz.id !== generatedQuiz.id),
      ]);
    } catch (error) {
      setQuizError(error instanceof Error ? error.message : "Unable to generate a quiz.");
    } finally {
      setQuizLoading(false);
    }
  }

  function openSavedQuiz(quiz: SavedQuiz) {
    setActiveQuiz(quiz);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizError("");
  }

  async function generateFlashcards() {
    if (!aiDocument || flashcardsLoading) return;

    setFlashcardsLoading(true);
    setFlashcardsError("");
    setActiveFlashcards([]);
    setActiveFlashcardIndex(0);
    setFlashcardFlipped(false);

    try {
      const response = await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: aiDocument.id, cardCount: 10 }),
      });
      const data = await response.json();

      if (!response.ok || !data.success || !Array.isArray(data.flashcards)) {
        throw new Error(data.error || "Unable to generate flashcards.");
      }

      const generatedCards = data.flashcards as SavedFlashcard[];
      if (generatedCards.length === 0) {
        throw new Error("No flashcards were returned.");
      }

      setActiveFlashcards(generatedCards);
      setSavedFlashcards((previous) => [
        ...generatedCards,
        ...previous.filter(
          (card) => !generatedCards.some((generated) => generated.id === card.id)
        ),
      ]);
    } catch (error) {
      setFlashcardsError(
        error instanceof Error ? error.message : "Unable to generate flashcards."
      );
    } finally {
      setFlashcardsLoading(false);
    }
  }

  function reviewSavedFlashcards() {
    setActiveFlashcards(savedFlashcards);
    setActiveFlashcardIndex(0);
    setFlashcardFlipped(false);
    setFlashcardsError("");
  }

  function resetFlashcardReview() {
    setActiveFlashcardIndex(0);
    setFlashcardFlipped(false);
  }

  function resetQuiz() {
    setQuizAnswers({});
    setQuizSubmitted(false);
  }

  async function openPdfAtCitation(pageNumber: number) {
    if (!aiDocument) return;
    await openPdf(aiDocument, pageNumber);
  }

  function closeAiChat() {
    if (aiLoading || chatHistoryLoading) return;

    setAiDocument(null);
    setQuestion("");
    setMessages([]);
    setAiError("");
    setShowQuiz(false);
    setShowFlashcards(false);
    setActiveFlashcards([]);
    setSavedFlashcards([]);
    setActiveFlashcardIndex(0);
    setFlashcardFlipped(false);
    setFlashcardsError("");
    setActiveQuiz(null);
    setSavedQuizzes([]);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizError("");
  }

  // Send the selected document ID and question to the RAG chat API
  async function askAi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!aiDocument || !question.trim() || aiLoading || chatHistoryLoading) return;

    const currentQuestion = question.trim();

    setMessages((prev) => [
      ...prev,
      { role: "user", content: currentQuestion },
    ]);

    setQuestion("");
    setAiError("");
    setAiLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          documentId: aiDocument.id,
          question: currentQuestion,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        const errorMessage =
          typeof data.error === "string"
            ? data.error
            : data.error?.message || "Unable to get an AI response.";

        throw new Error(errorMessage);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer || "I couldn't generate an answer.",
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong.";

      setAiError(message);
    } finally {
      setAiLoading(false);
    }
  }

  const filteredDocuments = documents.filter((doc) =>
    !activeCollection || doc.collection === activeCollection
  );

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-[#0B0B10] text-white flex items-center justify-center">
        <div className="text-sm text-slate-400">
          Loading your workspace...
        </div>
      </div>
    );
  }

  return (
    <div className="synapse-workspace min-h-screen bg-[#09090F] text-white flex font-sans selection:bg-violet-500/30">
      {/* Sidebar */}
      <aside className="hidden md:flex w-[272px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0C0C13] px-6 py-8 sticky top-0 h-screen">
        <h1 className="text-[25px] font-semibold tracking-[-0.04em]">
          Synapse<span className="text-violet-400">.</span>
        </h1>

        <p className="text-[10px] tracking-[0.22em] text-slate-500 mt-2 mb-14">
          PERSONAL KNOWLEDGE SPACE
        </p>

        <p className="text-[10px] tracking-widest text-slate-500 mb-4 px-3">
          WORKSPACE
        </p>

        <nav className="space-y-2">
          <button
            onClick={() => {
              setActiveCollection(null);
              setShowCollections(false);
              setShowProgress(false);
              setShowAnalytics(false);
              setShowPlanner(false);
              setShowSettings(false);
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${
              activeCollection === null && !showCollections && !showProgress && !showAnalytics && !showPlanner && !showSettings
                ? "bg-violet-500/10 text-violet-300"
                : "text-slate-400 hover:bg-white/5"
            }`}
          >
            <BookOpen size={18} /> Dashboard
          </button>

          <button
            onClick={() => {
              setActiveCollection(null);
              setShowCollections(true);
              setShowProgress(false);
              setShowAnalytics(false);
              setShowPlanner(false);
              setShowSettings(false);
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${showCollections ? "bg-violet-500/10 text-violet-300" : "text-slate-400 hover:bg-white/5"}`}
          >
            <FolderOpen size={18} /> Collections
          </button>

          <button
            onClick={() => {
              setShowPlanner(false);
              setShowProgress(false);
              setShowAnalytics(false);
              setShowCollections(false);
              setShowSettings(false);
              if (documents.length > 0) {
                openAiChat(documents[0]);
              } else {
                alert("Upload a PDF first to start an AI conversation.");
              }
            }}
            className="w-full flex items-center gap-3 rounded-lg text-slate-400 px-3 py-3 text-sm hover:bg-white/5"
          >
            <MessageSquare size={18} /> AI Assistant
          </button>
          <button
            onClick={() => {
              setActiveCollection(null);
              setShowCollections(false);
              setShowProgress(true);
              setShowAnalytics(false);
              setShowPlanner(false);
              setShowSettings(false);
              loadProgress();
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${showProgress ? "bg-violet-500/10 text-violet-300" : "text-slate-400 hover:bg-white/5"}`}
          >
            <GraduationCap size={18} /> Study Progress
          </button>
          <button
            onClick={() => {
              setActiveCollection(null);
              setShowCollections(false);
              setShowProgress(false);
              setShowAnalytics(true);
              setShowPlanner(false);
              setShowSettings(false);
              loadAnalytics();
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${showAnalytics ? "bg-violet-500/10 text-violet-300" : "text-slate-400 hover:bg-white/5"}`}
          >
            <BarChart3 size={18} /> Analytics
          </button>
          <button
            onClick={() => {
              setActiveCollection(null);
              setShowCollections(false);
              setShowProgress(false);
              setShowAnalytics(false);
              setShowPlanner(true);
              setShowSettings(false);
              loadPlanner();
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${showPlanner ? "bg-violet-500/10 text-violet-300" : "text-slate-400 hover:bg-white/5"}`}
          >
            <CalendarDays size={18} /> Study Planner
          </button>
        </nav>

        <div className="mt-12">
          <p className="text-[10px] tracking-widest text-slate-500 mb-4 px-3">
            PREFERENCES
          </p>

          <button
            type="button"
            onClick={() => {
              setActiveCollection(null);
              setShowProgress(false);
              setShowAnalytics(false);
              setShowPlanner(false);
              setShowCollections(false);
              setShowSettings(true);
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3.5 text-[13px] font-medium transition-all duration-200 ${showSettings ? "bg-violet-500/10 text-violet-300" : "text-slate-400 hover:bg-white/5"}`}
          >
            <Settings size={18} /> Settings
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 px-6 py-8 md:px-10 lg:px-14 xl:px-16 md:py-11">
        <div className="mx-auto w-full max-w-[1480px]">
        <header className="flex justify-between items-center mb-14">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">
              {showSettings ? "Account preferences" : showPlanner ? "Plan your learning" : showAnalytics ? "Your insights" : showProgress ? "Your learning" : showCollections ? "Your study materials" : activeCollection ? "Collection" : "Overview"}
            </p>

            <h2 className="text-3xl md:text-[38px] font-semibold tracking-[-0.04em] mt-3 leading-tight">
              {showSettings ? "Profile & Settings" : showPlanner ? "Study Planner" : showAnalytics ? "Dashboard Analytics" : showProgress ? "Study Progress" : showCollections ? "Collections" : activeCollection || "Welcome back"}
            </h2>

            <p className="text-sm text-slate-400 mt-2 leading-6">
              {showSettings
                ? "Manage your personal information, email addresses and account security."
                : showPlanner
                ? "Set daily study goals, organize tasks and keep track of deadlines."
                : showAnalytics
                ? "Understand your quiz performance, study activity and subject-wise progress."
                : showProgress
                ? "Track your learning activity and quiz performance."
                : showCollections
                ? "Browse your subjects and the PDFs saved in each collection."
                : activeCollection
                  ? "Manage your collection and study materials."
                  : "Continue where you left off."}
            </p>
          </div>

          <UserButton />
        </header>

        {activeCollection && (
          <button
            onClick={() => {
              setActiveCollection(null);
            }}
            className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-8"
          >
            <ChevronLeft size={17} /> Back to dashboard
          </button>
        )}

        {showSettings ? (
          <section className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 md:p-7">
              <h3 className="text-lg font-semibold">Your account</h3>
              <p className="mt-2 text-sm text-slate-400">Update your name, email addresses, profile details and security settings using your secure account manager.</p>
            </div>
            <div className="overflow-hidden rounded-2xl bg-white p-2 md:p-4">
              <UserProfile routing="hash" />
            </div>
          </section>
        ) : showCollections ? (
          <section className="mb-16">
            <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
              <div>
                <h3 className="text-[22px] font-semibold tracking-tight">Your Collections</h3>
                <p className="text-sm text-slate-500 mt-1">Organize your study materials by subject.</p>
              </div>
              <button onClick={() => setShowModal(true)} className="flex items-center gap-2 bg-white text-black hover:bg-slate-200 rounded-xl px-5 py-3 text-sm font-semibold transition-all duration-200">
                <Plus size={16} /> New collection
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {collections.map((collection) => (
                <button key={collection.id} onClick={() => { setShowCollections(false); setActiveCollection(collection.name); }} className="group text-left rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.045] to-white/[0.015] p-6 hover:border-violet-400/40 hover:bg-violet-500/[0.045] hover:-translate-y-0.5 transition-all duration-200">
                  <div className="w-11 h-11 rounded-xl bg-violet-500/10 ring-1 ring-violet-400/10 flex items-center justify-center group-hover:bg-violet-500/15"><FolderOpen size={19} className="text-violet-400" /></div>
                  <h4 className="font-semibold mt-6 text-[15px]">{collection.name}</h4>
                  <p className="text-xs text-slate-500 mt-2">{getDocumentCount(collection.name)} documents</p>
                </button>
              ))}
            </div>
            {collections.length === 0 && <div className="text-sm text-slate-500 py-8 text-center border border-dashed border-white/10 rounded-xl">No collections yet. Create your first collection.</div>}
          </section>
        ) : showPlanner ? (
          <section className="space-y-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[22px] font-semibold tracking-tight">Plan your study sessions</h3>
                <p className="mt-1 text-sm text-slate-400">Your tasks and goals are saved to your account.</p>
              </div>
              <button type="button" onClick={loadPlanner} disabled={plannerLoading} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50">
                {plannerLoading ? "Refreshing..." : "Refresh planner"}
              </button>
            </div>
            {plannerError && <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">{plannerError}</div>}
            {plannerLoading ? <div className="rounded-xl border border-white/10 p-8 text-center text-sm text-slate-400">Loading your planner...</div> : (
              <>
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-[0.8fr_1.2fr]">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                    <div className="flex items-center gap-2"><Clock3 size={18} className="text-violet-300" /><h4 className="font-semibold">Daily study goal</h4></div>
                    <p className="mt-2 text-sm text-slate-400">How many minutes do you want to study today?</p>
                    <div className="mt-5 flex items-center gap-3">
                      <input type="number" min={5} max={1440} step={5} value={dailyGoal} onChange={(event) => setDailyGoal(Math.max(5, Math.min(1440, Number(event.target.value) || 5)))} className="w-full rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-white outline-none focus:border-violet-400/50" />
                      <span className="text-sm text-slate-400">minutes</span>
                    </div>
                    <button type="button" onClick={saveDailyGoal} disabled={goalSaving} className="mt-4 w-full rounded-lg bg-violet-600 px-4 py-3 text-sm font-medium hover:bg-violet-500 disabled:opacity-50">{goalSaving ? "Saving..." : "Save today's goal"}</button>
                  </div>
                  <form onSubmit={createStudyTask} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                    <div className="flex items-center gap-2"><Plus size={18} className="text-violet-300" /><h4 className="font-semibold">Add a study task</h4></div>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input required value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Task title" className="sm:col-span-2 rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white outline-none focus:border-violet-400/50" />
                      <input value={taskDescription} onChange={(event) => setTaskDescription(event.target.value)} placeholder="Description (optional)" className="sm:col-span-2 rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white outline-none focus:border-violet-400/50" />
                      <select value={taskCollectionId} onChange={(event) => setTaskCollectionId(event.target.value)} className="rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white"><option value="">No subject</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>
                      <input required type="date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} className="rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white" />
                      <select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as "low" | "medium" | "high")} className="rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white"><option value="low">Low priority</option><option value="medium">Medium priority</option><option value="high">High priority</option></select>
                      <input type="number" min={5} max={1440} step={5} value={taskMinutes} onChange={(event) => setTaskMinutes(Math.max(5, Math.min(1440, Number(event.target.value) || 5)))} aria-label="Estimated minutes" className="rounded-lg border border-white/10 bg-[#171720] px-3 py-3 text-sm text-white" />
                    </div>
                    <button type="submit" disabled={taskSaving || !taskTitle.trim()} className="mt-4 w-full rounded-lg bg-violet-600 px-4 py-3 text-sm font-medium hover:bg-violet-500 disabled:opacity-50">{taskSaving ? "Adding task..." : "Add task"}</button>
                  </form>
                </div>
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-[0.9fr_1.1fr]">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <h4 className="font-semibold">Calendar</h4>
                      <div className="flex items-center gap-2"><button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth()-1, 1))} className="rounded-md border border-white/10 p-2 hover:bg-white/5" aria-label="Previous month"><ChevronLeft size={15}/></button><span className="min-w-28 text-center text-sm text-slate-300">{calendarMonth.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</span><button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth()+1, 1))} className="rounded-md border border-white/10 p-2 hover:bg-white/5" aria-label="Next month"><ChevronRight size={15}/></button></div>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((day) => <div key={day} className="py-2">{day}</div>)}</div>
                    <div className="grid grid-cols-7 gap-1">
                      {Array.from({length: new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1).getDay()},(_,i)=><div key={`blank-${i}`} />)}
                      {Array.from({length: new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0).getDate()},(_,i)=>{
                        const dayNumber=i+1;
                        const dateKey=`${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth()+1).padStart(2,"0")}-${String(dayNumber).padStart(2,"0")}`;
                        const dayTasks=studyTasks.filter((task)=>task.dueDate===dateKey);
                        const selected=selectedPlannerDate===dateKey;
                        return <button type="button" key={dateKey} onClick={()=>setSelectedPlannerDate(dateKey)} className={`relative flex aspect-square flex-col items-center justify-center rounded-lg text-sm ${selected?"bg-violet-600 text-white":"text-slate-300 hover:bg-white/10"}`}><span>{dayNumber}</span>{dayTasks.length>0&&<span className={`mt-0.5 h-1 w-1 rounded-full ${selected?"bg-white":"bg-violet-400"}`} />}</button>;
                      })}
                    </div>
                    <p className="mt-4 text-xs text-slate-500">Select a date to see its tasks. Dots mark dates with scheduled tasks.</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold">Tasks for {new Date(`${selectedPlannerDate}T12:00:00`).toLocaleDateString(undefined,{month:"long",day:"numeric",year:"numeric"})}</h4><p className="mt-1 text-xs text-slate-500">{studyTasks.filter((task)=>task.dueDate===selectedPlannerDate).length} scheduled</p></div><button type="button" onClick={()=>{setSelectedPlannerDate(new Date().toLocaleDateString("en-CA"));setCalendarMonth(new Date(new Date().getFullYear(),new Date().getMonth(),1));}} className="text-xs text-violet-300 hover:text-violet-200">Today</button></div>
                    <div className="space-y-3">
                      {studyTasks.filter((task)=>task.dueDate===selectedPlannerDate).length===0 ? <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">No tasks scheduled for this date.</div> : studyTasks.filter((task)=>task.dueDate===selectedPlannerDate).map((task)=> (
                        <div key={task.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                          <button type="button" onClick={()=>toggleStudyTask(task)} className="mt-0.5 text-violet-300" aria-label={task.isCompleted?"Mark task incomplete":"Mark task complete"}>{task.isCompleted?<CheckCircle2 size={19}/>:<Circle size={19}/>}</button>
                          <div className="min-w-0 flex-1"><p className={`text-sm font-medium ${task.isCompleted?"text-slate-500 line-through":"text-slate-100"}`}>{task.title}</p>{task.description&&<p className="mt-1 text-xs text-slate-500">{task.description}</p>}<div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500"><span>{task.collectionName || (task as StudyTask & { collection?: string }).collection || "General"}</span><span>·</span><span>{task.estimatedMinutes} min</span><span>·</span><span className={task.priority==="high"?"text-red-300":task.priority==="low"?"text-slate-400":"text-amber-300"}>{task.priority} priority</span></div></div>
                          <button type="button" onClick={()=>deleteStudyTask(task.id)} className="text-slate-500 hover:text-red-300" aria-label="Delete task"><Trash2 size={16}/></button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <h4 className="font-semibold">All upcoming tasks</h4>
                  <div className="mt-4 space-y-2">{studyTasks.filter((task)=>!task.isCompleted).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,8).map((task)=><button type="button" key={task.id} onClick={()=>{setSelectedPlannerDate(task.dueDate);setCalendarMonth(new Date(Number(task.dueDate.slice(0,4)),Number(task.dueDate.slice(5,7))-1,1));}} className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/10 px-4 py-3 text-left hover:bg-white/[0.04]"><span className="min-w-0 truncate text-sm text-slate-200">{task.title}</span><span className="shrink-0 text-xs text-slate-500">{new Date(`${task.dueDate}T12:00:00`).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</span></button>)}{studyTasks.every((task)=>task.isCompleted)&&<p className="text-sm text-slate-500">No pending tasks. Add a task above to plan your next study session.</p>}</div>
                </div>
              </>
            )}
          </section>
        ) : showAnalytics ? (
          <section className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[22px] font-semibold tracking-tight">Your learning analytics</h3>
                <p className="mt-1 text-sm text-slate-400">A closer look at your recent activity and performance.</p>
              </div>
              <button
                type="button"
                onClick={loadAnalytics}
                disabled={analyticsLoading}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50"
              >
                <RefreshCw size={15} className={analyticsLoading ? "animate-spin" : ""} />
                {analyticsLoading ? "Refreshing..." : "Refresh analytics"}
              </button>
            </div>

            {analyticsError && <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">{analyticsError}</div>}
            {analyticsLoading && !analytics ? (
              <div className="rounded-xl border border-white/10 p-8 text-center text-sm text-slate-400">Loading your analytics...</div>
            ) : analytics ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {[
                    { label: "Current streak", value: analytics.streak.current, detail: "Consecutive active days" },
                    { label: "Longest streak", value: analytics.streak.longest, detail: "Your personal best" },
                    { label: "Active study days", value: analytics.streak.totalActiveDays, detail: "Days with recorded activity" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                      <p className="text-sm text-slate-400">{item.label}</p>
                      <p className="mt-3 text-3xl font-semibold">{item.value}</p>
                      <p className="mt-2 text-xs text-slate-500">{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold">Study streak calendar</h4>
                      <p className="mt-1 text-sm text-slate-400">Days with at least one recorded study activity.</p>
                    </div>
                    <span className="text-xs text-slate-500">{analytics.streak.activeDates.length} active days recorded</span>
                  </div>
                  {(() => {
                    const now = new Date();
                    const year = now.getFullYear();
                    const month = now.getMonth();
                    const firstDay = new Date(year, month, 1).getDay();
                    const daysInMonth = new Date(year, month + 1, 0).getDate();
                    const active = new Set(analytics.streak.activeDates);
                    return (
                      <div className="mt-5">
                        <p className="mb-4 text-sm font-medium text-slate-300">{now.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
                        <div className="grid grid-cols-7 gap-2 text-center">
                          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day} className="pb-1 text-xs text-slate-500">{day}</span>)}
                          {Array.from({ length: firstDay }, (_, index) => <span key={`empty-${index}`} />)}
                          {Array.from({ length: daysInMonth }, (_, index) => {
                            const day = index + 1;
                            const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                            const studied = active.has(key);
                            return <span key={key} title={studied ? "Study activity recorded" : "No recorded activity"} className={`mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-xs ${studied ? "bg-emerald-400/20 font-semibold text-emerald-300 ring-1 ring-emerald-400/30" : "bg-white/[0.04] text-slate-500"}`}>{day}</span>;
                          })}
                        </div>
                        <div className="mt-4 flex items-center gap-2 text-xs text-slate-500"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/60" /> Active study day</div>
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {[
                    { label: "Documents added · 7 days", value: analytics.activity.reduce((sum, day) => sum + day.documents, 0), detail: "New study materials" },
                    { label: "Quiz attempts · 7 days", value: analytics.activity.reduce((sum, day) => sum + day.quizzes, 0), detail: "Completed assessments" },
                    { label: "Flashcard reviews · 7 days", value: analytics.activity.reduce((sum, day) => sum + day.flashcards, 0), detail: "Cards reviewed" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                      <p className="text-sm text-slate-400">{item.label}</p>
                      <p className="mt-3 text-3xl font-semibold">{item.value}</p>
                      <p className="mt-2 text-xs text-slate-500">{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="font-semibold">Quiz performance over time</h4>
                        <p className="mt-1 text-sm text-slate-400">Your latest 10 completed quiz attempts.</p>
                      </div>
                      <span className="text-xs text-slate-500">Score (%)</span>
                    </div>
                    {analytics.performance.length > 0 ? (
                      <div className="mt-6">
                        <div className="relative h-44 border-b border-l border-white/10">
                          {[0, 25, 50, 75, 100].map((tick) => (
                            <div key={tick} className="absolute left-0 right-0 border-t border-dashed border-white/[0.07]" style={{ bottom: `${tick}%` }}>
                              <span className="absolute -left-8 -top-2 text-[10px] text-slate-500">{tick}</span>
                            </div>
                          ))}
                          <div className="absolute inset-0 flex items-end justify-around px-2">
                            {analytics.performance.map((item, index) => (
                              <div key={`${item.date}-${index}`} className="group relative flex h-full flex-1 items-end justify-center">
                                <div className="w-3/5 max-w-8 rounded-t-md bg-violet-500/80 transition hover:bg-violet-400" style={{ height: `${Math.max(3, Math.min(100, item.score))}%` }} title={`${item.title}: ${item.score}%`} />
                                <div className="pointer-events-none absolute bottom-full z-10 mb-2 hidden w-40 rounded-lg border border-white/10 bg-[#171720] p-2 text-left text-[11px] shadow-xl group-hover:block">
                                  <p className="font-medium text-white">{item.score}%</p>
                                  <p className="mt-1 text-slate-400">{item.title}</p>
                                  <p className="mt-1 text-slate-500">{new Date(item.date).toLocaleDateString()}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="mt-3 flex justify-between text-[10px] text-slate-500">
                          <span>{new Date(analytics.performance[0].date).toLocaleDateString()}</span>
                          <span>{new Date(analytics.performance[analytics.performance.length - 1].date).toLocaleDateString()}</span>
                        </div>
                        <div className="mt-5 space-y-2">
                          {analytics.performance.slice().reverse().slice(0, 4).map((item, index) => (
                            <div key={`${item.date}-recent-${index}`} className="flex items-center justify-between gap-3 text-xs">
                              <span className="min-w-0 truncate text-slate-400">{item.title}</span>
                              <span className="shrink-0 font-medium text-slate-200">{item.score}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : <div className="mt-8 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">Complete a quiz to see your performance trend.</div>}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <h4 className="font-semibold">Study activity · last 7 days</h4>
                    <p className="mt-1 text-sm text-slate-400">Documents added, quizzes completed and flashcards reviewed.</p>
                    {analytics.activity.length > 0 ? (
                      <div className="mt-7 space-y-4">
                        {analytics.activity.map((day) => {
                          const total = day.documents + day.quizzes + day.flashcards;
                          const max = Math.max(1, ...analytics.activity.map((entry) => entry.documents + entry.quizzes + entry.flashcards));
                          return (
                            <div key={day.date} className="grid grid-cols-[52px_1fr_28px] items-center gap-3">
                              <span className="text-xs text-slate-500">{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" })}</span>
                              <div className="flex h-3 overflow-hidden rounded-full bg-white/[0.06]">
                                <div className="h-full bg-sky-400" style={{ width: `${(day.documents / max) * 100}%` }} />
                                <div className="h-full bg-violet-400" style={{ width: `${(day.quizzes / max) * 100}%` }} />
                                <div className="h-full bg-emerald-400" style={{ width: `${(day.flashcards / max) * 100}%` }} />
                              </div>
                              <span className="text-right text-xs tabular-nums text-slate-300">{total}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : <div className="mt-8 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">Your activity will appear here as you study.</div>}
                    <div className="mt-6 flex flex-wrap gap-4 border-t border-white/10 pt-4 text-[11px] text-slate-400">
                      <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-sky-400" /> Documents</span>
                      <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-violet-400" /> Quizzes</span>
                      <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Flashcards</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <div>
                    <h4 className="font-semibold">Subject-wise progress</h4>
                    <p className="mt-1 text-sm text-slate-400">Learning activity grouped by your collections.</p>
                  </div>
                  {analytics.subjects.length > 0 ? (
                    <div className="mt-6 space-y-5">
                      {analytics.subjects.map((subject) => {
                        const total = subject.documents + subject.quizAttempts + subject.flashcardReviews;
                        const max = Math.max(1, ...analytics.subjects.map((entry) => entry.documents + entry.quizAttempts + entry.flashcardReviews));
                        return (
                          <div key={subject.collectionId}>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-medium text-slate-200">{subject.name}</span>
                              <span className="text-xs text-slate-500">{subject.documents} documents · {subject.quizAttempts} quiz attempts · {subject.flashcardReviews} reviews</span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400" style={{ width: `${(total / max) * 100}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : <div className="mt-6 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">Add documents to your collections to see subject-wise activity.</div>}
                </div>
              </>
            ) : !analyticsError ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">Your analytics will appear here as you add documents, complete quizzes and review flashcards.</div>
            ) : null}
          </section>
        ) : showProgress ? (
          <section className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[22px] font-semibold tracking-tight">Your learning overview</h3>
                <p className="mt-1 text-sm text-slate-400">Activity recorded from your saved quizzes and flashcard reviews.</p>
              </div>
              <button
                type="button"
                onClick={loadProgress}
                disabled={progressLoading}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50"
              >
                {progressLoading ? "Refreshing..." : "Refresh progress"}
              </button>
            </div>

            {progressError && (
              <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">{progressError}</div>
            )}

            {progressLoading && !progress ? (
              <div className="rounded-xl border border-white/10 p-8 text-center text-sm text-slate-400">Loading your study progress...</div>
            ) : progress ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    { label: "Documents uploaded", value: progress.totalDocuments, detail: "Available study documents" },
                    { label: "Quiz attempts", value: progress.totalQuizAttempts, detail: `${progress.totalQuizzes} quizzes generated` },
                    { label: "Average quiz score", value: `${progress.averageQuizScore}%`, detail: `${progress.totalCorrectAnswers} correct out of ${progress.totalQuestionsAttempted}` },
                    { label: "Flashcard reviews", value: progress.totalFlashcardReviews, detail: `${progress.knownFlashcardAnswers} answers known` },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                      <p className="text-sm text-slate-400">{item.label}</p>
                      <p className="mt-3 text-3xl font-semibold text-white">{item.value}</p>
                      <p className="mt-2 text-xs text-slate-500">{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <h4 className="font-semibold">Quiz performance</h4>
                    <p className="mt-1 text-sm text-slate-400">Average score across all completed attempts.</p>
                    <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${Math.min(100, Math.max(0, progress.averageQuizScore))}%` }} />
                    </div>
                    <p className="mt-3 text-sm text-slate-300">{progress.averageQuizScore}% average</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <h4 className="font-semibold">Flashcard confidence</h4>
                    <p className="mt-1 text-sm text-slate-400">Cards marked as known across all reviews.</p>
                    <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress.totalFlashcardReviews ? (progress.knownFlashcardAnswers / progress.totalFlashcardReviews) * 100 : 0}%` }} />
                    </div>
                    <p className="mt-3 text-sm text-slate-300">{progress.totalFlashcardReviews ? Math.round((progress.knownFlashcardAnswers / progress.totalFlashcardReviews) * 100) : 0}% marked as known</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <h4 className="font-semibold">Overall study activity</h4>
                  <p className="mt-1 text-sm text-slate-400">Combined documents, completed quiz attempts and flashcard reviews.</p>
                  <p className="mt-4 text-3xl font-semibold">{progress.overallActivity}</p>
                  <p className="mt-1 text-xs text-slate-500">Recorded learning activities</p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-semibold">Quiz history</h4>
                      <p className="mt-1 text-sm text-slate-400">Review your previous attempts and see which answers were correct.</p>
                    </div>
                    <span className="text-xs text-slate-500">{quizHistory.length} attempts</span>
                  </div>

                  {quizHistoryError && (
                    <p className="mt-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{quizHistoryError}</p>
                  )}

                  {quizHistoryLoading ? (
                    <p className="mt-5 text-sm text-slate-400">Loading quiz history...</p>
                  ) : quizHistory.length === 0 ? (
                    <div className="mt-5 rounded-xl border border-dashed border-white/10 p-7 text-center">
                      <p className="text-sm text-slate-300">No completed quizzes yet.</p>
                      <p className="mt-1 text-xs text-slate-500">Your completed quiz attempts will appear here.</p>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-3">
                      {quizHistory.map((attempt) => {
                        const percentage = attempt.totalQuestions > 0
                          ? Math.round((attempt.score / attempt.totalQuestions) * 100)
                          : 0;
                        return (
                          <div key={attempt.attemptId} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-100">{attempt.quizTitle}</p>
                                <p className="mt-1 text-xs text-slate-500">{attempt.collectionName} · {attempt.documentName}</p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {attempt.completedAt
                                    ? new Date(attempt.completedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                                    : "Completion date unavailable"}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-4">
                                <div className="text-right">
                                  <p className="text-lg font-semibold text-white">{attempt.score}/{attempt.totalQuestions}</p>
                                  <p className="text-xs text-slate-400">{percentage}%</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedHistoryAttempt(attempt)}
                                  className="rounded-lg border border-violet-400/30 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/10"
                                >
                                  View results
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {selectedHistoryAttempt && (
                  <div className="rounded-2xl border border-violet-400/20 bg-violet-500/[0.04] p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-violet-300">Attempt details</p>
                        <h4 className="mt-2 text-lg font-semibold">{selectedHistoryAttempt.quizTitle}</h4>
                        <p className="mt-1 text-sm text-slate-400">
                          {selectedHistoryAttempt.score} correct out of {selectedHistoryAttempt.totalQuestions}
                          {" · "}
                          {selectedHistoryAttempt.totalQuestions > 0
                            ? Math.round((selectedHistoryAttempt.score / selectedHistoryAttempt.totalQuestions) * 100)
                            : 0}% score
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryAttempt(null)}
                        className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
                      >
                        Close details
                      </button>
                    </div>

                    {selectedHistoryAttempt.questions?.length ? (
                      <div className="mt-6 space-y-4">
                        {selectedHistoryAttempt.questions.map((item, index) => {
                          const selectedAnswer = selectedHistoryAttempt.answers?.[String(index)];
                          const isCorrect = selectedAnswer === item.correctAnswer;
                          return (
                            <div key={`${selectedHistoryAttempt.attemptId}-${index}`} className="rounded-xl border border-white/10 bg-[#11111a] p-4">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="text-sm font-medium text-slate-100">Q{index + 1}. {item.question}</p>
                                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] ${isCorrect ? "bg-emerald-400/10 text-emerald-300" : "bg-red-400/10 text-red-300"}`}>
                                  {isCorrect ? "Correct" : "Incorrect"}
                                </span>
                              </div>
                              <div className="mt-3 space-y-2">
                                {item.options.map((option, optionIndex) => {
                                  const isRightAnswer = optionIndex === item.correctAnswer;
                                  const isChosenAnswer = optionIndex === selectedAnswer;
                                  return (
                                    <div
                                      key={optionIndex}
                                      className={`rounded-lg border px-3 py-2 text-xs ${
                                        isRightAnswer
                                          ? "border-emerald-400/30 bg-emerald-400/[0.07] text-emerald-200"
                                          : isChosenAnswer
                                            ? "border-red-400/30 bg-red-400/[0.07] text-red-200"
                                            : "border-white/[0.06] text-slate-400"
                                      }`}
                                    >
                                      {String.fromCharCode(65 + optionIndex)}. {option}
                                      {isRightAnswer ? " · Correct answer" : isChosenAnswer ? " · Your answer" : ""}
                                    </div>
                                  );
                                })}
                              </div>
                              {item.explanation && (
                                <p className="mt-3 text-xs leading-5 text-slate-400">Explanation: {item.explanation}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-5 text-sm text-slate-400">Question details are not available for this attempt. The score is still saved in your history.</p>
                    )}
                  </div>
                )}
              </>
            ) : !progressError ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">Your study progress will appear here as you study, complete quizzes and review flashcards.</div>
            ) : null}
          </section>
        ) : (
        <>
        {/* Quick actions and collections */}
        {!activeCollection && (
          <>
            <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-16">
              <div className="group relative overflow-hidden rounded-2xl border border-violet-400/20 bg-gradient-to-br from-violet-500/[0.13] via-[#171323] to-[#111019] p-8 md:p-9 shadow-[0_18px_55px_rgba(0,0,0,0.18)] transition-all duration-300 hover:border-violet-400/40">
                <Sparkles size={21} className="text-violet-400" />

                <h3 className="text-xl font-semibold tracking-tight mt-6">
                  AI Assistant
                </h3>

                <p className="text-sm text-slate-400 mt-2 leading-6">
                  Get contextual answers from your study materials.
                </p>

                <button
                  onClick={() => {
                    if (documents.length > 0) {
                      openAiChat(documents[0]);
                    } else {
                      alert(
                        "Upload a PDF first to start an AI conversation."
                      );
                    }
                  }}
                  className="mt-6 flex items-center gap-2 bg-violet-600 hover:bg-violet-500 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg shadow-violet-950/30 transition-all duration-200"
                >
                  Start a conversation <ArrowUpRight size={16} />
                </button>
              </div>

              <div className="group rounded-2xl border border-white/[0.09] bg-gradient-to-br from-white/[0.045] to-white/[0.015] p-8 md:p-9 shadow-[0_18px_55px_rgba(0,0,0,0.14)] transition-all duration-300 hover:border-white/20">
                <Upload size={21} className="text-slate-400" />

                <h3 className="text-xl font-semibold tracking-tight mt-6">
                  Add study materials
                </h3>

                <p className="text-sm text-slate-400 mt-2 leading-6">
                  Upload notes, textbooks and PDF documents.
                </p>

                <button
                  onClick={openUpload}
                  className="mt-6 flex items-center gap-2 border border-white/15 hover:bg-white/5 rounded-xl px-5 py-3 text-sm font-medium transition-all duration-200"
                >
                  Upload documents <ArrowUpRight size={16} />
                </button>
              </div>
            </section>

            {/* Collections */}
            <section className="mb-16">
              <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
                <div>
                  <h3 className="text-[22px] font-semibold tracking-tight">
                    Your Collections
                  </h3>

                  <p className="text-sm text-slate-500 mt-1">
                    Organize your study materials.
                  </p>
                </div>

                <button
                  onClick={() => setShowModal(true)}
                  className="flex items-center gap-2 bg-white text-black hover:bg-slate-200 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg shadow-violet-950/30 transition-all duration-200"
                >
                  <Plus size={16} /> New collection
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {collections.map((collection) => (
                  <button
                    key={collection.id}
                    onClick={() => {
                      setActiveCollection(collection.name);
                    }}
                    className="group text-left rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.045] to-white/[0.015] p-6 hover:border-violet-400/40 hover:bg-violet-500/[0.045] hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <div className="w-11 h-11 rounded-xl bg-violet-500/10 ring-1 ring-violet-400/10 flex items-center justify-center transition-colors group-hover:bg-violet-500/15">
                      <FolderOpen
                        size={19}
                        className="text-violet-400"
                      />
                    </div>

                    <h4 className="font-semibold mt-6 text-[15px]">
                      {collection.name}
                    </h4>

                    <p className="text-xs text-slate-500 mt-2">
                      {getDocumentCount(collection.name)} documents
                    </p>
                  </button>
                ))}
              </div>

              {collections.length === 0 && (
                <div className="text-sm text-slate-500 py-8 text-center border border-dashed border-white/10 rounded-xl">
                  No collections yet. Create your first collection.
                </div>
              )}
            </section>
          </>
        )}

        {/* Documents */}
        <section>
          <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
            <div>
              <h3 className="text-[22px] font-semibold tracking-tight">
                {activeCollection
                  ? "Collection Documents"
                  : "Recent Documents"}
              </h3>

              <p className="text-sm text-slate-500 mt-1">
                {activeCollection
                  ? "Documents saved in this collection."
                  : "Your uploaded study materials."}
              </p>
            </div>

            {activeCollection && (
              <button
                onClick={openUpload}
                className="flex items-center gap-2 bg-white text-black hover:bg-slate-200 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg shadow-violet-950/30 transition-all duration-200"
              >
                <Plus size={16} /> Add document
              </button>
            )}
          </div>

          <div className="space-y-3">
            {filteredDocuments.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 transition-colors hover:border-white/[0.14]"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <FileText
                    className="text-violet-400 shrink-0"
                    size={22}
                  />

                  <div className="min-w-0">
                    <p className="text-sm font-medium break-all">
                      {doc.name}
                    </p>

                    <p className="text-xs text-slate-500 mt-1">{doc.collection}</p>
                    {processingStatuses[doc.id] && (
                      <p className={`mt-2 text-xs ${processingStatuses[doc.id] === "failed" ? "text-red-300" : processingStatuses[doc.id] === "ready" ? "text-emerald-300" : "text-violet-300"}`}>
                        {processingStatuses[doc.id] === "processing" ? "Processing PDF…" : processingStatuses[doc.id] === "ready" ? "Ready to study" : "Processing failed"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => openPdf(doc)}
                    disabled={loadingPdf === doc.id}
                    className="flex items-center gap-2 rounded-lg border border-violet-400/30 px-3 py-2 text-xs text-violet-300 hover:bg-violet-500/10 disabled:opacity-50"
                  >
                    <Eye size={15} />
                    {loadingPdf === doc.id ? "Opening..." : "View PDF"}
                  </button>

                  {processingStatuses[doc.id] === "failed" && (
                    <button onClick={() => retryDocumentProcessing(doc.id)} disabled={processingStatuses[doc.id] === "processing"} className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                      Retry processing
                    </button>
                  )}
                  <button
                    onClick={() => openAiChat(doc)}
                    className="flex items-center gap-2 rounded-lg border border-violet-400/30 px-3 py-2 text-xs text-violet-300 hover:bg-violet-500/10"
                  >
                    <Sparkles size={15} /> Ask AI
                  </button>

                  <select
                    value={doc.collectionId}
                    onChange={(e) =>
                      moveDocument(doc.id, e.target.value)
                    }
                    className="max-w-40 rounded-lg bg-[#20202A] border border-white/10 px-2 py-2 text-xs text-white"
                    title="Move to another collection"
                  >
                    {collections.map((collection) => (
                      <option
                        key={collection.id}
                        value={collection.id}
                      >
                        {collection.name}
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={() => deleteDocument(doc.id)}
                    className="text-slate-500 hover:text-red-400 p-2"
                    title="Delete document"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}

            {filteredDocuments.length === 0 && (
              <div className="text-sm text-slate-500 py-10 text-center border border-dashed border-white/10 rounded-xl">
                No documents found. Upload a PDF to get started.
              </div>
            )}
          </div>
        </section>
        </>
        )}
        </div>
      </main>

      {/* Create collection modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#15151D] p-6">
            <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
              <h3 className="text-lg font-semibold">
                Create collection
              </h3>

              <button onClick={() => setShowModal(false)}>
                <X size={20} className="text-slate-400" />
              </button>
            </div>

            <label className="text-sm text-slate-300">
              Collection name
            </label>

            <input
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") createCollection();
              }}
              placeholder="e.g. Machine Learning"
              className="w-full mt-2 rounded-lg bg-white/5 border border-white/10 px-4 py-3 text-sm outline-none focus:border-violet-500"
            />

            <div className="flex justify-end gap-3 mt-7">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white"
              >
                Cancel
              </button>

              <button
                onClick={createCollection}
                disabled={!collectionName.trim()}
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-sm font-medium"
              >
                Create collection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#15151D] p-6">
            <div className="flex flex-wrap justify-between items-end gap-4 mb-7">
              <h3 className="text-lg font-semibold">
                Upload documents
              </h3>

              <button onClick={() => setShowUpload(false)}>
                <X size={20} className="text-slate-400" />
              </button>
            </div>

            <label className="text-sm text-slate-300">
              Select collection
            </label>

            <select
              value={selectedCollection}
              onChange={(e) => {
                setSelectedCollection(e.target.value);
                setUploadError("");
              }}
              className="w-full mt-2 mb-4 rounded-lg bg-[#20202A] border border-white/10 px-4 py-3 text-sm text-white outline-none"
            >
              <option value="">Choose a collection</option>

              {collections.map((collection) => (
                <option
                  key={collection.id}
                  value={collection.id}
                >
                  {collection.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!selectedCollection}
              onClick={() => fileInputRef.current?.click()}
              className="w-full border border-dashed border-white/20 rounded-xl p-8 text-center cursor-pointer hover:border-violet-400/50 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Upload
                className="mx-auto text-violet-400 mb-3"
                size={28}
              />

              <p className="text-sm font-medium">
                Click to select PDF files
              </p>

              <p className="text-xs text-slate-500 mt-2">
                PDF documents only
              </p>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={uploadDocuments}
            />

            {uploadError && (
              <p className="text-xs text-red-400 mt-3">
                {uploadError}
              </p>
            )}

            <p className="text-xs text-slate-500 mt-4">
              Select a collection before choosing your files.
            </p>
          </div>
        </div>
      )}

      {/* PDF Preview */}
      {previewUrl && (
        <div className="fixed inset-0 z-[80] bg-black/90 flex flex-col p-3 md:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <FileText
                className="text-violet-400 shrink-0"
                size={20}
              />

              <h3 className="text-sm font-medium truncate">
                {previewName}
              </h3>
            </div>

            <button
              onClick={closePreview}
              className="flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 px-4 py-2 text-sm shrink-0"
            >
              <X size={17} /> Close
            </button>
          </div>

          <iframe
            src={`${previewUrl}#page=${previewPage}`}
            title={previewName}
            className="w-full flex-1 rounded-xl bg-white"
          />
        </div>
      )}

      {/* AI Chat Modal */}
      {aiDocument && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#05050A]/85 p-2 backdrop-blur-md md:p-6 font-sans">
          <div className="flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-[24px] border border-violet-300/15 bg-[#101019] shadow-[0_24px_100px_rgba(0,0,0,0.65)] font-sans md:h-[88vh]">
            {/* Chat header */}
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#141420] px-4 py-4 md:px-6">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/10 shadow-inner shadow-violet-500/10">
                  <Bot size={21} className="text-violet-400" />
                </div>

                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold tracking-tight text-white">Synapse AI</h3>

                  <p className="mt-1 max-w-[42vw] truncate text-xs text-slate-400">
                    Working with <span className="text-violet-200">{aiDocument.name}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowQuiz((value) => !value);
                    setShowFlashcards(false);
                    setActiveQuiz(null);
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-all duration-200 ${showQuiz ? "border-violet-400/50 bg-violet-500/15 text-violet-200 shadow-lg shadow-violet-950/20" : "border-white/[0.09] bg-white/[0.025] text-slate-300 hover:border-violet-400/40 hover:bg-violet-500/[0.06] hover:text-white"}`}
                >
                  <GraduationCap size={16} /> {showQuiz ? "Back to chat" : "AI Quiz"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowFlashcards((value) => !value);
                    setShowQuiz(false);
                    setActiveFlashcards([]);
                    setActiveFlashcardIndex(0);
                    setFlashcardFlipped(false);
                    setFlashcardsError("");
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-all duration-200 ${showFlashcards ? "border-violet-400/50 bg-violet-500/15 text-violet-200 shadow-lg shadow-violet-950/20" : "border-white/[0.09] bg-white/[0.025] text-slate-300 hover:border-violet-400/40 hover:bg-violet-500/[0.06] hover:text-white"}`}
                >
                  <BookOpen size={16} /> {showFlashcards ? "Back to chat" : "Flashcards"}
                </button>
                <button
                  onClick={closeAiChat}
                  disabled={aiLoading || chatHistoryLoading}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] text-slate-400 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                >
                  <X size={21} />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-6 overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.055),transparent_48%)] px-4 py-5 md:px-7 md:py-7 font-sans">
              {showQuiz ? (
                <div className="mx-auto w-full max-w-3xl space-y-6 py-2">
                  <div className="relative overflow-hidden rounded-[22px] border border-violet-400/15 bg-[linear-gradient(135deg,rgba(124,58,237,0.16),rgba(255,255,255,0.025)_58%,rgba(99,102,241,0.07))] p-5 md:p-7">
                    <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-violet-500/10 blur-3xl" />
                    <div className="relative flex flex-wrap items-start justify-between gap-4">
                    <div className="max-w-xl">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-300">Practice mode</p>
                      <h3 className="mt-2 text-2xl font-semibold tracking-tight text-white md:text-[28px]">Test your understanding</h3>
                      <p className="mt-2 text-sm leading-6 text-slate-400">Generate a quiz using only the content in <span className="font-medium text-slate-200">{aiDocument.name}</span>.</p>
                    </div>
                    <button
                      type="button"
                      onClick={generateQuiz}
                      disabled={quizLoading}
                      className="relative flex shrink-0 items-center gap-2 rounded-xl border border-violet-300/20 bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/30 transition hover:-translate-y-0.5 hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Sparkles size={16} /> {quizLoading ? "Generating..." : "Generate 10 questions"}
                    </button>
                    </div>
                    <div className="relative mt-5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="rounded-full border border-white/10 bg-black/15 px-3 py-1.5">10 questions</span>
                      <span className="rounded-full border border-white/10 bg-black/15 px-3 py-1.5">Multiple choice</span>
                      <span className="rounded-full border border-white/10 bg-black/15 px-3 py-1.5">Based on your PDF</span>
                    </div>
                  </div>

                  {quizLoading && (
                    <div className="flex items-center gap-3 rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] p-5 text-sm text-slate-300">
                      <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-violet-300/25 border-t-violet-300" />
                      <span>Reading your PDF and creating your quiz. This may take a little while...</span>
                    </div>
                  )}
                  {quizError && (
                    <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{quizError}</div>
                  )}

                  {!activeQuiz && savedQuizzes.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h4 className="text-sm font-semibold text-slate-200">Previously generated quizzes</h4>
                        <span className="text-xs text-slate-500">{savedQuizzes.length} saved</span>
                      </div>
                      {savedQuizzes.map((quiz) => (
                        <button
                          key={quiz.id}
                          type="button"
                          onClick={() => openSavedQuiz(quiz)}
                          className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-violet-400/30 hover:bg-violet-500/[0.045]"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-200">{quiz.title}</span>
                            <span className="mt-1 block text-xs text-slate-500">{quiz.questions?.length ?? 0} questions</span>
                          </span>
                          <ArrowUpRight size={16} className="shrink-0 text-violet-300" />
                        </button>
                      ))}
                    </div>
                  )}

                  {activeQuiz && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 md:p-5">
                        <div>
                          <h4 className="font-semibold text-white">{activeQuiz.title}</h4>
                          <p className="mt-1 text-xs text-slate-400">{activeQuiz.questions.length} multiple-choice questions</p>
                        </div>
                        <button type="button" onClick={resetQuiz} className="flex items-center gap-2 text-xs text-slate-400 hover:text-white">
                          <RotateCcw size={14} /> Restart
                        </button>
                      </div>

                      {activeQuiz.questions.map((item, questionIndex) => (
                        <section key={`${activeQuiz.id}-${questionIndex}`} className="rounded-2xl border border-white/[0.08] bg-[#151520]/80 p-4 shadow-[0_12px_36px_rgba(0,0,0,0.12)] md:p-5">
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <span className="text-xs font-semibold uppercase tracking-wider text-violet-300">Question {questionIndex + 1}</span>
                            {item.pageNumber ? <button type="button" onClick={() => openPdfAtCitation(item.pageNumber!)} className="text-xs text-violet-300 underline underline-offset-2">Page {item.pageNumber}</button> : null}
                          </div>
                          <p className="mb-4 text-sm font-medium leading-6 text-slate-100">{item.question}</p>
                          <div className="space-y-2">
                            {item.options.map((option, optionIndex) => {
                              const selected = quizAnswers[questionIndex] === optionIndex;
                              const isCorrect = item.correctAnswer === optionIndex;
                              const showResult = quizSubmitted;
                              return (
                                <button
                                  key={optionIndex}
                                  type="button"
                                  disabled={quizSubmitted}
                                  onClick={() => setQuizAnswers((previous) => ({ ...previous, [questionIndex]: optionIndex }))}
                                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm leading-6 transition-all duration-150 ${showResult && isCorrect ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-200" : showResult && selected && !isCorrect ? "border-red-400/50 bg-red-400/10 text-red-200" : selected ? "border-violet-400/50 bg-violet-500/10 text-white shadow-[0_0_0_1px_rgba(167,139,250,0.08)]" : "border-white/[0.08] bg-black/10 text-slate-300 hover:border-violet-400/30 hover:bg-violet-500/[0.035]"}`}
                                >
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current/30 text-xs">{String.fromCharCode(65 + optionIndex)}</span>
                                  <span className="pt-0.5">{option}</span>
                                </button>
                              );
                            })}
                          </div>
                          {quizSubmitted && (
                            <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm">
                              <p className="font-medium text-emerald-300">Correct answer: {item.options[item.correctAnswer]}</p>
                              <p className="mt-1 leading-6 text-slate-300">{item.explanation}</p>
                            </div>
                          )}
                        </section>
                      ))}

                      {quizSubmitted ? (
                        <div className="rounded-2xl border border-violet-400/25 bg-[linear-gradient(135deg,rgba(124,58,237,0.14),rgba(255,255,255,0.025))] p-6 text-center">
                          <p className="text-sm text-slate-300">Your score</p>
                          <p className="mt-1 text-3xl font-semibold text-white">{activeQuiz.questions.reduce((score, item, index) => score + (quizAnswers[index] === item.correctAnswer ? 1 : 0), 0)} / {activeQuiz.questions.length}</p>
                          <button type="button" onClick={resetQuiz} className="mt-4 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium hover:bg-violet-500">Try again</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={submitQuiz}
                          disabled={quizSaving || Object.keys(quizAnswers).length !== activeQuiz.questions.length}
                          className="w-full rounded-xl border border-violet-300/20 bg-violet-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/20 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {quizSaving ? "Saving result..." : "Submit answers"}
                        </button>
                      )}
                    </div>
                  )}

                  {!activeQuiz && savedQuizzes.length === 0 && !quizLoading && !quizError && (
                    <div className="rounded-2xl border border-dashed border-violet-300/20 bg-white/[0.015] p-10 text-center">
                      <GraduationCap size={28} className="mx-auto text-violet-300" />
                      <p className="mt-3 text-sm font-medium text-slate-200">Your quiz will appear here</p>
                      <p className="mt-1 text-xs text-slate-500">Generate a quiz to practise what you have learned from this PDF.</p>
                    </div>
                  )}
                </div>
              ) : showFlashcards ? (
                <div className="mx-auto w-full max-w-2xl space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-violet-300">Revision mode</p>
                      <h3 className="mt-2 text-xl font-semibold">Study with flashcards</h3>
                      <p className="mt-1 text-sm text-slate-400">Generate cards from {aiDocument.name} and review them at your own pace.</p>
                    </div>
                    <button
                      type="button"
                      onClick={generateFlashcards}
                      disabled={flashcardsLoading}
                      className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Sparkles size={16} /> {flashcardsLoading ? "Generating..." : "Generate 10 flashcards"}
                    </button>
                  </div>

                  {flashcardsLoading && (
                    <div className="rounded-xl border border-violet-400/20 bg-violet-500/[0.06] p-5 text-sm text-slate-300">
                      Reading your PDF and creating your flashcards. This may take a little while...
                    </div>
                  )}

                  {flashcardsError && (
                    <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{flashcardsError}</div>
                  )}

                  {activeFlashcards.length > 0 ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm text-slate-400">Card {activeFlashcardIndex + 1} of {activeFlashcards.length}</p>
                        <button type="button" onClick={resetFlashcardReview} className="flex items-center gap-2 text-xs text-slate-400 hover:text-white">
                          <RotateCcw size={14} /> Start over
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setFlashcardFlipped((value) => !value)}
                        className="flex min-h-[280px] w-full flex-col items-center justify-center rounded-2xl border border-violet-400/30 bg-violet-500/[0.07] p-8 text-center transition hover:border-violet-300/60"
                      >
                        <span className="text-xs font-semibold uppercase tracking-widest text-violet-300">
                          {flashcardFlipped ? "Answer" : "Question"}
                        </span>
                        <span className="mt-6 max-w-xl text-lg font-medium leading-8 text-white">
                          {flashcardFlipped
                            ? activeFlashcards[activeFlashcardIndex]?.answer
                            : activeFlashcards[activeFlashcardIndex]?.question}
                        </span>
                        <span className="mt-8 text-xs text-slate-500">Click the card to {flashcardFlipped ? "see the question" : "reveal the answer"}</span>
                      </button>

                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={activeFlashcardIndex === 0}
                          onClick={() => {
                            setActiveFlashcardIndex((index) => Math.max(0, index - 1));
                            setFlashcardFlipped(false);
                          }}
                          className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={activeFlashcardIndex >= activeFlashcards.length - 1}
                          onClick={() => {
                            setActiveFlashcardIndex((index) => Math.min(activeFlashcards.length - 1, index + 1));
                            setFlashcardFlipped(false);
                          }}
                          className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>

                      {flashcardFlipped && (
                        <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                          <p className="text-center text-sm text-slate-300">How well did you remember this answer?</p>
                          {flashcardsError && <p className="text-center text-xs text-red-300">{flashcardsError}</p>}
                          <div className="flex flex-wrap justify-center gap-3">
                            <button
                              type="button"
                              onClick={() => recordFlashcardReview(false)}
                              disabled={flashcardReviewSaving}
                              className="rounded-lg border border-white/15 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50"
                            >
                              {flashcardReviewSaving ? "Saving..." : "Need more practice"}
                            </button>
                            <button
                              type="button"
                              onClick={() => recordFlashcardReview(true)}
                              disabled={flashcardReviewSaving}
                              className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium hover:bg-violet-500 disabled:opacity-50"
                            >
                              {flashcardReviewSaving ? "Saving..." : "I knew this"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : savedFlashcards.length > 0 ? (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                      <p className="text-sm font-medium text-slate-200">You have {savedFlashcards.length} saved flashcards for this PDF.</p>
                      <button type="button" onClick={reviewSavedFlashcards} className="mt-4 rounded-lg border border-violet-400/30 px-4 py-2.5 text-sm text-violet-200 hover:bg-violet-500/10">
                        Review saved flashcards
                      </button>
                    </div>
                  ) : !flashcardsLoading && !flashcardsError ? (
                    <div className="rounded-xl border border-dashed border-white/10 p-8 text-center">
                      <BookOpen size={28} className="mx-auto text-violet-300" />
                      <p className="mt-3 text-sm font-medium text-slate-200">Your flashcards will appear here</p>
                      <p className="mt-1 text-xs text-slate-500">Generate flashcards to revise the important concepts in this PDF.</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
              {chatHistoryLoading && (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Loading your previous conversation...
                </div>
              )}

              {messages.length === 0 && !chatHistoryLoading && !aiError && (
                <div className="h-full flex flex-col items-center justify-center text-center">
                  <div className="w-14 h-14 rounded-2xl bg-violet-500/10 flex items-center justify-center mb-5">
                    <Sparkles
                      size={27}
                      className="text-violet-400"
                    />
                  </div>

                  <h3 className="text-xl font-semibold tracking-tight text-white">
                    What would you like to understand?
                  </h3>

                  <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">
                    I'll use your uploaded document to answer questions,
                    explain concepts and help you prepare for exams.
                  </p>

                  <div className="flex flex-wrap justify-center gap-2 mt-6">
                    {[
                      "Summarise this document",
                      "Explain the important concepts",
                      "Give me exam questions",
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => setQuestion(suggestion)}
                        className="rounded-full border border-white/[0.09] bg-white/[0.025] px-4 py-2.5 text-xs text-slate-300 transition hover:border-violet-400/40 hover:bg-violet-500/[0.07] hover:text-violet-100"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex gap-3 ${
                    message.role === "user"
                      ? "justify-end"
                      : "justify-start"
                  }`}
                >
                  {message.role === "assistant" && (
                    <div className="w-8 h-8 shrink-0 rounded-lg bg-violet-500/15 flex items-center justify-center">
                      <Bot
                        size={17}
                        className="text-violet-400"
                      />
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3.5 text-sm leading-7 font-sans md:max-w-[82%] ${
                      message.role === "user"
                        ? "rounded-br-md bg-gradient-to-br from-violet-600 to-violet-700 text-white whitespace-pre-wrap shadow-lg shadow-violet-950/20"
                        : "rounded-bl-md border border-white/[0.06] bg-[#1A1A26] text-slate-200"
                    }`}
                  >
                    {message.role === "assistant" ? (
                      <>
                        <MarkdownContent
                          content={message.content}
                          onPageCitation={openPdfAtCitation}
                        />

                        {message.sources && message.sources.length > 0 && (
                          <div className="mt-4 border-t border-white/10 pt-3">
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Sources from your PDF
                            </p>
                            <div className="space-y-2">
                              {message.sources.map((source, sourceIndex) => (
                                <div
                                  key={`${source.pageNumber ?? "unknown"}-${sourceIndex}`}
                                  className="rounded-lg border border-white/10 bg-black/20 p-3"
                                >
                                  <div className="mb-1 flex items-center justify-between gap-3">
                                    <span className="text-xs font-medium text-violet-300">
                                      {source.pageNumber
                                        ? `Page ${source.pageNumber}`
                                        : "PDF source"}
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      {typeof source.similarity === "number"
                                        ? `${Math.round(source.similarity * 100)}% match`
                                        : ""}
                                    </span>
                                  </div>
                                  <p className="text-xs leading-5 text-slate-400">
                                    {source.content}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      message.content
                    )}
                  </div>
                </div>
              ))}

              {aiLoading && (
                <div className="flex items-center gap-3 text-sm text-slate-400">
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center">
                    <Bot
                      size={17}
                      className="text-violet-400"
                    />
                  </div>

                  Reading your PDF and preparing an answer...
                </div>
              )}

              {aiError && (
                <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-xl p-3">
                  {aiError}
                </div>
              )}

              <div ref={chatEndRef} />
                </>
              )}
            </div>

            {/* Question input */}
            {!showQuiz && !showFlashcards && <form
              onSubmit={askAi}
              className="border-t border-white/[0.08] bg-[#141420] p-4 md:px-6 md:py-5"
            >
              <div className="flex items-end gap-3 rounded-2xl border border-white/[0.1] bg-[#0C0C14] p-2.5 shadow-inner shadow-black/20 transition focus-within:border-violet-400/50 focus-within:ring-2 focus-within:ring-violet-500/10">
                <textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Ask a question about this PDF..."
                  rows={2}
                  className="min-h-[48px] flex-1 resize-none bg-transparent px-3 py-3 text-sm leading-6 text-slate-100 outline-none placeholder:text-slate-500 font-sans"
                />

                <button
                  type="submit"
                  disabled={!question.trim() || aiLoading || chatHistoryLoading}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-950/30 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send size={17} />
                </button>
              </div>

              <p className="text-[11px] text-slate-500 mt-3 text-center">
                AI answers are generated from your selected PDF. Verify
                important information.
              </p>
            </form>}
          </div>
        </div>
      )}
      <style jsx global>{`
        .synapse-workspace {
          background:
            radial-gradient(ellipse at 78% -12%, rgba(124, 58, 237, .16), transparent 34%),
            radial-gradient(ellipse at 8% 42%, rgba(91, 33, 182, .08), transparent 30%),
            #09090f;
          min-height: 100vh;
        }
        .synapse-workspace main {
          min-width: 0;
          animation: synapse-enter .45s ease both;
        }
        .synapse-workspace aside {
          background: linear-gradient(180deg, rgba(15, 14, 25, .98), rgba(10, 10, 17, .98));
          border-color: rgba(167, 139, 250, .12);
          box-shadow: 18px 0 55px rgba(0, 0, 0, .16);
        }
        .synapse-workspace main > header {
          padding-bottom: 1.35rem;
          margin-bottom: 2.25rem;
          border-bottom: 1px solid rgba(255, 255, 255, .065);
        }
        .synapse-workspace main h3 {
          letter-spacing: -.035em;
        }
        .synapse-workspace main h4 {
          letter-spacing: -.018em;
        }
        .synapse-workspace main [class*="rounded-2xl"][class*="border"] {
          border-color: rgba(167, 139, 250, .13);
          box-shadow: 0 12px 34px rgba(0, 0, 0, .13);
        }
        .synapse-workspace main [class*="rounded-2xl"][class*="bg-white/\[0.02\]"],
        .synapse-workspace main [class*="rounded-2xl"][class*="bg-white/\[0.03\]"] {
          background: linear-gradient(145deg, rgba(255,255,255,.035), rgba(255,255,255,.012));
          backdrop-filter: blur(12px);
        }
        .synapse-workspace main input:not([type="checkbox"]),
        .synapse-workspace main textarea,
        .synapse-workspace main select {
          color-scheme: dark;
        }
        .synapse-workspace main input:focus,
        .synapse-workspace main textarea:focus,
        .synapse-workspace main select:focus {
          outline: none;
          border-color: rgba(167, 139, 250, .58);
          box-shadow: 0 0 0 3px rgba(139, 92, 246, .10);
        }
        .synapse-workspace main button {
          -webkit-tap-highlight-color: transparent;
        }
        .synapse-workspace main button:not(:disabled) {
          transition-property: background-color, border-color, color, box-shadow, transform;
          transition-duration: 180ms;
          transition-timing-function: ease;
        }
        .synapse-workspace main button:focus-visible,
        .synapse-workspace aside button:focus-visible {
          outline: 2px solid rgba(167, 139, 250, .85);
          outline-offset: 3px;
        }
        .synapse-workspace main [class*="border-dashed"] {
          border-color: rgba(167, 139, 250, .25);
          background: rgba(139, 92, 246, .025);
        }
        .synapse-workspace main [class*="text-slate-500"] {
          color: #85849a;
        }
        .synapse-workspace main [class*="text-slate-400"] {
          color: #aaa8bb;
        }
        .synapse-workspace main [class*="bg-violet-600"] {
          box-shadow: 0 8px 24px rgba(109, 40, 217, .22);
        }
        .synapse-workspace main [class*="bg-violet-600"]:hover:not(:disabled) {
          box-shadow: 0 10px 30px rgba(139, 92, 246, .30);
          transform: translateY(-1px);
        }
        .synapse-workspace main [class*="bg-violet-500/10"] {
          box-shadow: inset 0 0 0 1px rgba(167, 139, 250, .08);
        }
        .synapse-workspace main [class*="overflow-y-auto"] {
          scrollbar-width: thin;
          scrollbar-color: rgba(139, 92, 246, .28) transparent;
        }
        .synapse-workspace main [class*="overflow-y-auto"]::-webkit-scrollbar {
          width: 6px;
        }
        .synapse-workspace main [class*="overflow-y-auto"]::-webkit-scrollbar-thumb {
          background: rgba(139, 92, 246, .28);
          border-radius: 999px;
        }
        @keyframes synapse-enter {
          from { opacity: 0; transform: translateY(7px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (max-width: 767px) {
          .synapse-workspace main {
            padding-left: 1rem;
            padding-right: 1rem;
            padding-top: 1.5rem;
          }
          .synapse-workspace main > header {
            margin-bottom: 1.5rem;
            gap: .75rem;
            align-items: flex-start;
          }
          .synapse-workspace main [class*="grid-cols-3"] {
            grid-template-columns: repeat(1, minmax(0, 1fr));
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .synapse-workspace main { animation: none; }
          .synapse-workspace main *, .synapse-workspace aside * {
            scroll-behavior: auto !important;
            transition-duration: .01ms !important;
          }
        }
      `}</style>
    </div>
  );
}
