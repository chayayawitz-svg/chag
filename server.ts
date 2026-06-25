import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Lazy load Gemini API Client
let aiClient: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY input is required. Please set it in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// REST API for Game Generation
app.post("/api/generate-game", async (req, res) => {
  try {
    const {
      holiday,
      participantsCount,
      ageRange,
      location,
      style,
      traditionLevel,
      customNotes
    } = req.body;

    if (!holiday || !style) {
      return res.status(400).json({ error: "מידע חסר: נא לציין חג ואופי משחק." });
    }

    const ai = getGeminiClient();

    // Construct custom prompt to Gemini to generate the perfect social card / trivia / active game plan in Hebrew.
    const userPrompt = `
      עליך ליצור תוכנית שלמה למשחק חברתי ומשפחתי מקורי המותאם אישית לחג: "${holiday}".
      
      פרטי המשפחה והאירוע המבוקש:
      - מספר משתתפים: כ-${participantsCount || "12"} אנשים.
      - טווח גילאים: ${ageRange || "מגיל 6 ועד 75"}.
      - מיקום המשחק: ${location || "בסלון לאחר הארוחה / שולחן החג"}.
      - אופי המשחק המבוקש: ${style === "trivia" ? "משחק טריוויה מצחיק ומגבש" : style === "missions" ? "משימות אקטיביות קלות ומשעשעות" : style === "conversation" ? "כרטיסיות שיח מעוררות מחשבה והומור" : "משחק תחרותי ומשימות קבוצתיות בין שתי קבוצות"}.
      - רמת התחברות למסורת: ${traditionLevel || "משולב - קליל והומוריסטי עם נגיעות של מסורת החג"}.
      ${customNotes ? `- הערות מיוחדות ובקשות של המשפחה: ${customNotes}` : ""}
      
      הנחיות חשובות למשחק:
      1. כתוב הכל בעברית טבעית, זורמת, חמה ומכבדת.
      2. יש ליצור שם למשחק שיהיה קליט ומותאם לחג.
      3. מטרת המשחק, ציוד (דברים פשוטים שיש בכל בית) וחוקי משחק ברורים וקלים מאוד להבנה.
      4. התוכן המפורט (החלק הכי חשוב):
         - אם נבחר טריוויה (trivia): ספק בדיוק 15 שאלות טריוויה ברמות קושי שונות (קל, בינוני, קשה) עם 4 אפשרויות לכל שאלה, אינדקס תשובה נכונה (0 עד 3), הסבר קצר ומצחיק/מעניין, וניקוד (קל=10, בינוני=20, קשה=30).
         - אם נבחרו משימות (missions): ספק בדיוק 10 משימות אקטיביות קלות, מצחיקות ומותאמות משפחתית (למשל: למצוא חפץ, להציג משהו בפנטומימה, לענות בחרוזים). לכל משימה ציין דרגת קושי, זמן קצוב בשניות (למשל 60), וטיפ ספציפי.
         - אם נבחרו כרטיסיות שיח (conversation): ספק בדיוק 15 כרטיסיות של שאלות היכרות וגיבוש משפחתיות סביב ערכי החג או זכרונות משפחתיים, כולל כותרת נושא לכל כרטיסייה ורעיון לשאלת המשך.
         - אם נבחרה תחרות קבוצות (competition): ספק בדיוק 10 אתגרים/משימות תחרותיים בין קבוצה א' לקבוצה ב' עם נקודות ומגבלת זמן (למשל: תחרות קיפול מפיות מהיר, אתגר זיכרון מהחג וכו').
      5. ספק לפחות 4 טיפים חכמים לשילוב כל הגילאים (על מנת שגם הילד בן ה-6 וגם הסבא/סבתא ירגישו חלק מהותי!).
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: userPrompt,
      config: {
        systemInstruction: "You are an expert family dynamic games designer, specializing in creating warm, funny, educational, and uniting group games for major Jewish holidays. Your outputs must always be in fluent, exciting Hebrew, tailored to the requested family parameters. You strictly format your replies as JSON following the exact schema provided.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["gameName", "tagline", "objective", "materials", "rules", "ageIntegrationTips"],
          properties: {
            gameName: {
              type: Type.STRING,
              description: "שם המשחק בעברית (למשל: 'החידון הגדול של פסח')"
            },
            tagline: {
              type: Type.STRING,
              description: "סיסמה קלילה או כותרת משנה למשחק"
            },
            objective: {
              type: Type.STRING,
              description: "מטרת המשחק המרכזית (למשל: לצבור את כמות המועצה הרבה ביותר, או ליהנות יחד)"
            },
            materials: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "רשימת ציוד פשוט נדרש"
            },
            rules: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "שלבי וחוקי המשחק בקצרה"
            },
            triviaQuestions: {
              type: Type.ARRAY,
              description: "15 שאלות טריוויה אם המשחק הוא trivia, אחרת מערך ריק",
              items: {
                type: Type.OBJECT,
                required: ["id", "question", "options", "answerIndex", "explanation", "points", "difficulty"],
                properties: {
                  id: { type: Type.INTEGER },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  answerIndex: { type: Type.INTEGER, description: "האינדקס של התשובה הנכונה מתוך 4 האפשרויות, 0 עד 3" },
                  explanation: { type: Type.STRING, description: "הסבר קצר, חינוכי או הומוריסטי על התשובה" },
                  points: { type: Type.INTEGER },
                  difficulty: { type: Type.STRING, description: "קל / בינוני / קשה" }
                }
              }
            },
            missions: {
              type: Type.ARRAY,
              description: "10 משימות משעשעות אם המשחק הוא missions, אחרת מערך ריק",
              items: {
                type: Type.OBJECT,
                required: ["id", "title", "description", "timeLimit", "tips", "points"],
                properties: {
                  id: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  timeLimit: { type: Type.INTEGER, description: "זמן בשניות לביצוע המשימה" },
                  tips: { type: Type.STRING, description: "איך להתאים לילדים קטנים או למנוע קושי ממבוגרים" },
                  points: { type: Type.INTEGER }
                }
              }
            },
            conversationCards: {
              type: Type.ARRAY,
              description: "15 כרטיסיות שיח אם המשחק הוא conversation, אחרת מערך ריק",
              items: {
                type: Type.OBJECT,
                required: ["id", "topic", "prompt", "suggestedFollowup"],
                properties: {
                  id: { type: Type.INTEGER },
                  topic: { type: Type.STRING, description: "נושא הכרטיסייה (למשל: 'זיכרון מתוק', 'החלום שלי')" },
                  prompt: { type: Type.STRING, description: "השאלה או הנושא לשיחה" },
                  suggestedFollowup: { type: Type.STRING, description: "רעיון לשאלה נוספת המעודדת השתתפות" }
                }
              }
            },
            groupChallenges: {
              type: Type.ARRAY,
              description: "10 אתגרי קבוצה אם המשחק הוא competition, אחרת מערך ריק",
              items: {
                type: Type.OBJECT,
                required: ["id", "roundName", "task", "points", "timeLimit"],
                properties: {
                  id: { type: Type.INTEGER },
                  roundName: { type: Type.STRING, description: "סיבוב המשחק (למשל: אתגר המפיות, ספונטניות בהצגה)" },
                  task: { type: Type.STRING, description: "תיאור האתגר לשתי הקבוצות ראש בראש" },
                  points: { type: Type.INTEGER },
                  timeLimit: { type: Type.INTEGER }
                }
              }
            },
            ageIntegrationTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "לפחות 4 טיפים לשילוב ילדים ומבוגרים יחדיו"
            }
          }
        }
      }
    });

    const textResult = response.text;
    if (!textResult) {
      throw new Error("לא התקבל מידע חזרה מהמודל");
    }

    const gameData = JSON.parse(textResult);
    res.json(gameData);
  } catch (error: any) {
    console.error("Error generating game:", error);
    res.status(500).json({ error: error.message || "אירעה שגיאה ביצירת המשחק מהשרת" });
  }
});

// Setup development or production environment
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Integration of Vite Dev Server
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware registered");
  } else {
    // Serve static files in production
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Express server running on http://localhost:${PORT}`);
  });
}

startServer();
