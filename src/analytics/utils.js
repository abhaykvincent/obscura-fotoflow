/**
 * FotoFlow GA4 event helpers.
 *
 * Keep event parameters aggregate and non-identifying. Never send names,
 * emails, phone numbers, referral codes, raw URLs, PINs, photo metadata,
 * filenames, or free-text form values to Google Analytics.
 */
import { logEvent, setUserProperties } from "firebase/analytics";
import { analytics } from "../firebase/app";

const colorYellow = "#ffd426";
const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
/* eslint-disable no-restricted-globals */
export const isDeveloper =
    userAgent.includes("Mozilla/5.0") &&
    userAgent.includes("Intel Mac OS X 10_15_7") &&
    userAgent.includes("AppleWebKit/537.36") &&
    typeof screen !== "undefined" &&
    screen.width === 1920 &&
    screen.height === 1080;
/* eslint-enable no-restricted-globals */

export const isProduction = process.env.NODE_ENV === "production";

// These keys can contain direct identifiers, customer content, or secrets.
// Existing call sites are filtered centrally so accidental PII does not leak.
const SENSITIVE_PARAM = /(email|phone|mobile|name|domain|url|uri|referral|invite|pin|password|token|filename|file_name|address|message|comment|description|user_id|studio_id|client_id|photo_id|project_id|collection_id)/i;
const MAX_STRING_LENGTH = 80;

const sanitizeParams = (params = {}) =>
    Object.entries(params).reduce((safe, [key, value]) => {
        if (SENSITIVE_PARAM.test(key) || value === undefined || value === null) return safe;
        if (typeof value === "string") {
            // Reject URL-like and email-like values even under an innocuous key.
            if (/https?:\/\//i.test(value) || /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/.test(value)) return safe;
            safe[key] = value.slice(0, MAX_STRING_LENGTH);
        } else if (typeof value === "number" && Number.isFinite(value)) {
            safe[key] = value;
        } else if (typeof value === "boolean") {
            safe[key] = value;
        }
        return safe;
    }, {});

export const trackEvent = (eventName, eventParams = {}) => {
    const safeParams = sanitizeParams(eventParams);
    if (isProduction && analytics) {
        try {
            logEvent(analytics, eventName, safeParams);
        } catch (error) {
            // Analytics must never interrupt the core photographer/client flow.
            if (isDeveloper) console.warn("GA event failed:", eventName, error);
        }
    } else if (!isProduction) {
        console.log(
            `%c 💻 GA Event: ${eventName} \n${JSON.stringify(safeParams, null, 2)}`,
            `color: ${colorYellow}; `
        );
    }
};

export const setUserType = (userType) => {
    const safeUserType = ["Photographer", "Client", "Guest", "developer"].includes(userType)
        ? userType
        : "unknown";

    if (isProduction && analytics) {
        try {
            setUserProperties(analytics, {
                user_type: isDeveloper ? "developer" : safeUserType,
            });
        } catch (error) {
            if (isDeveloper) console.warn("GA user property failed:", error);
        }
    } else if (!isProduction) {
        console.log(`%c 💻 GA User Type: ${safeUserType}`, `color: ${colorYellow};`);
    }
};
