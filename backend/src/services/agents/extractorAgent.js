/**
 * AGENT 1: EXTRACTOR
 * Version: extractor-v1.2.0
 *
 * Responsibilities:
 * - Understand incoming citizen messages (English, Hindi, Bengali, Romanized Bengali, Mixed, emojis, typos)
 * - Detect language
 * - Extract explicit location (NEVER invent missing locations -> null)
 * - Extract people_affected and injuries (NEVER invent -> null)
 * - Identify resources_needed and disaster_type
 * - Validate against strict JSON schema
 */

const { callGeminiExtraction, validateExtractedSchema } = require('../geminiClient');
const { sanitizeText, detectPromptInjection } = require('../securityService');
const { HYDERABAD_NODES } = require('../hyderabadGraphRouter');

const AGENT_NAME = 'EXTRACTOR';
const PROMPT_VERSION = 'extractor-v1.2.0';

// Known locations with verified coordinates (Hyderabad + major disaster demo hubs)
const VERIFIED_LOCATION_COORDS = {
  ...Object.fromEntries(
    Object.entries(HYDERABAD_NODES).map(([name, coords]) => [name.toLowerCase(), { name, lat: coords.lat, lng: coords.lng }])
  ),
  'secunderabad': { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
  'salt lake': { name: 'Salt Lake', lat: 22.5867, lng: 88.4173 },
  'howrah': { name: 'Howrah', lat: 22.5958, lng: 88.2636 },
  'kolkata': { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  'sundarbans': { name: 'Sundarbans', lat: 21.9497, lng: 89.1833 },
  'digha': { name: 'Digha', lat: 21.6266, lng: 87.5074 },
  'siliguri': { name: 'Siliguri', lat: 26.7271, lng: 88.3953 },
  'darjeeling': { name: 'Darjeeling', lat: 27.0410, lng: 88.2663 },
  'patna': { name: 'Patna', lat: 25.5941, lng: 85.1376 },
  'guwahati': { name: 'Guwahati', lat: 26.1445, lng: 91.7362 }
};

const NUMBER_WORDS = {
  // English
  'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6,
  'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10, 'eleven': 11, 'twelve': 12,
  'fifteen': 15, 'twenty': 20, 'thirty': 30, 'fifty': 50,
  // Hindi (Romanized & Devanagari)
  'ek': 1, 'do': 2, 'teen': 3, 'char': 4, 'paanch': 5, 'panch': 5, 'chhah': 6, 'saat': 7, 'aath': 8, 'nau': 9, 'das': 10,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  // Bengali (Romanized & Bangla)
  'eki': 1, 'dui': 2, 'dujon': 2, 'tin': 3, 'tinjon': 3, 'charjon': 4, 'pach': 5, 'pachjon': 5, 'choy': 6, 'sat': 7, 'aat': 8, 'noy': 9, 'dosh': 10,
  'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'দশ': 10
};

const ROMANIZED_BENGALI_MARKERS = [
  'bonna', 'jol', 'manush', 'ahoto', 'nouka', 'agun', 'bhukompo', 'dorkar',
  'shiggir', 'taratari', 'bachao', 'sahajjo', 'bari', 'atke', 'ache', 'achhe',
  'kothay', 'khub', 'bipod', 'khabar', 'paniyo', 'chikitsha', 'ekhane',
  'amader', 'keu', 'dujon', 'tinjon', 'charjon', 'pachjon', 'ghor'
];

const ROMANIZED_HINDI_MARKERS = [
  'baadh', 'badh', 'paani', 'pani', 'log', 'ghayal', 'madad', 'bachao', 'aag',
  'bhukamp', 'fas', 'fase', 'phanse', 'chahiye', 'jaldi', 'turant', 'yahan',
  'hamare', 'ghar', 'doob', 'raha', 'rahi', 'rahe', 'hai', 'hain', 'bhejo',
  'khana', 'dawai', 'nav', 'naav'
];

function detectLanguage(text) {
  // Exclude shared danda/double-danda (\u0964-\u0965) used in both Hindi and Bengali
  const hasDevanagari = /[\u0900-\u0963\u0966-\u097F]/.test(text);
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);
  const lower = text.toLowerCase();

  const romBengaliHits = ROMANIZED_BENGALI_MARKERS.filter(w => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;
  const romHindiHits = ROMANIZED_HINDI_MARKERS.filter(w => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;

  if ((hasDevanagari || hasBengali) && hasLatin) {
    // Check if latin is substantial (not just a single number/ID)
    const latinWords = (lower.match(/[a-z]{3,}/g) || []).length;
    if (latinWords >= 2) return 'Mixed';
  }
  if (hasDevanagari) return 'Hindi';
  if (hasBengali) return 'Bengali';
  if ((romBengaliHits >= 1 || romHindiHits >= 1) && hasLatin) {
    const englishWords = (lower.match(/\b(need|help|urgent|flood|fire|trapped|injured|people|water|food|boat|ambulance|shelter|rescue|collapsed|road|near|at|in|please|emergency)\b/gi) || []).length;
    if (englishWords >= 2) return 'Mixed';
    if (romBengaliHits > romHindiHits) return 'Bengali';
    if (romHindiHits >= romBengaliHits) return 'Hindi';
  }
  if (hasLatin) return 'English';
  return 'Unknown';
}

function extractLocation(text) {
  const lower = text.toLowerCase();

  // 1. Check known verified locations
  for (const [key, info] of Object.entries(VERIFIED_LOCATION_COORDS)) {
    const regex = new RegExp(`\\b${key.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (regex.test(lower)) {
      return {
        location: info.name,
        coordinates: { lat: info.lat, lng: info.lng },
        isKnownCoordinate: true
      };
    }
  }

  // 2. Check explicit prepositional location patterns (e.g. "near Sector 5", "at MG Road", "in Block B")
  const prepMatch = text.match(/\b(?:near|at|in|from|opposite|behind)\s+([A-Z0-9][A-Za-z0-9\s,\-]{2,40}?)(?=\.|,|!|\?|$|\s+(?:people|persons|injured|trapped|need|urgent|please|flood|fire))/);
  if (prepMatch && prepMatch[1]) {
    const candidate = prepMatch[1].trim();
    const stopWords = ['danger', 'trouble', 'water', 'fire', 'pain', 'need', 'critical', 'emergency', 'help'];
    if (!stopWords.includes(candidate.toLowerCase()) && candidate.length >= 3) {
      return {
        location: candidate,
        coordinates: null,
        isKnownCoordinate: false
      };
    }
  }

  // 3. NEVER invent a missing location
  return {
    location: null,
    coordinates: null,
    isKnownCoordinate: false
  };
}

function extractCounts(text) {
  const lower = text.toLowerCase();
  let people_affected = null;
  let injuries = null;

  // Bengali compound number words (e.g., তিনজন)
  const BENGALI_COMPOUND_NUMS = {
    'একজন': 1, 'দুজন': 2, 'দুইজন': 2, 'তিনজন': 3, 'চারজন': 4, 'পাঁচজন': 5,
    'ছয়জন': 6, 'সাতজন': 7, 'আটজন': 8, 'নয়জন': 9, 'দশজন': 10
  };

  // Injuries explicit count
  const injuryDigitMatch = text.match(/(\d+)\s*(?:people|persons|log|manush|aadmi|vyakti|victims|patients)?\s*(?:injured|injurd|hurt|wounded|burned|ghayal|ahoto|घायल|আহত)/i);
  if (injuryDigitMatch) {
    injuries = parseInt(injuryDigitMatch[1], 10);
  } else {
    for (const [word, val] of Object.entries(NUMBER_WORDS)) {
      const re = new RegExp(`(?:^|\\s)${word}\\s+(?:people|persons|log|manush|aadmi|vyakti|victims|person|man|woman)?\\s*(?:injured|injurd|hurt|ghayal|ahoto|घायल|আহত)`, 'i');
      if (re.test(text)) {
        injuries = val;
        break;
      }
    }
  }

  // People affected / trapped explicit count
  const peopleDigitMatch = text.match(/(\d+)\s*(?:people|persons|victims|families|workers|residents|students|children|elderly|log|manush|jan|jon|लोग|মানুষ|জন)(?=$|\s|[.,!?;।])/i)
    || text.match(/(\d+)\s*(?:trapped|traped|stranded|stuck|affected|missing|dead|fase|phanse|atke|फंसे|আটকে)(?=$|\s|[.,!?;।])/i);
  if (peopleDigitMatch) {
    people_affected = parseInt(peopleDigitMatch[1], 10);
  } else {
    for (const [comp, val] of Object.entries(BENGALI_COMPOUND_NUMS)) {
      if (text.includes(comp)) {
        people_affected = val;
        break;
      }
    }
    if (people_affected === null) {
      let sum = 0;
      for (const [word, val] of Object.entries(NUMBER_WORDS)) {
        const re = new RegExp(`(?:^|\\s)${word}\\s+(?:people|persons|victims|families|workers|children|elderly\\s+person|elderly|person|log|manush|trapped|traped|stranded|atke|fase|लोग|মানুষ|জন)`, 'gi');
        const matches = text.match(re);
        if (matches && matches.length > 0) {
          sum += val * matches.length;
        }
      }
      if (sum > 0) people_affected = sum;
    }
  }

  // If injuries reported but people_affected not separately stated, people_affected >= injuries
  if (injuries !== null && people_affected === null) {
    people_affected = injuries;
  }

  return { people_affected, injuries };
}

function extractDisasterType(text) {
  const lower = text.toLowerCase();
  if (/flood|flod|waterlog|submerged|drowning|bonna|jol|baadh|badh|पाणी|पानी|बाढ़|বন্যা|জল|🌊/.test(lower)) return 'Flood';
  if (/cyclone|storm|hurricane|typhoon|ghurni|toofan|तूफान|ঘূর্ণিঝড়|🌀/.test(lower)) return 'Cyclone';
  if (/earthquake|tremor|quake|bhukamp|bhukompo|भूकंप|ভূমিকম্প/.test(lower)) return 'Earthquake';
  if (/landslide|mudslide|bhooskhalan|भूस्खलन|ধস/.test(lower)) return 'Landslide';
  if (/fire|burn|smoke|blaze|aag|agun|आग|আগুন|🔥/.test(lower)) return 'Fire';
  if (/collapse|accident|crash|medical|cardiac|hazmat|chemical|gas leak/.test(lower)) return 'Other';
  return 'Unknown';
}

function extractResourcesNeeded(text, disasterType) {
  const lower = text.toLowerCase();
  const resources = new Set();

  if (/ambulance|ambualnce|medical|doctor|hospital|injured|injurd|cardiac|bleeding|chikitsha|dawai|ahoto|ghayal|घायल|আহত|এম্বুলেন্স|अस्पताल|🚑/.test(lower)) {
    resources.add('ambulance');
    resources.add('medical_team');
  }
  if (/rescue|trapped|traped|stranded|stuck|collapse|rubble|debris|bachao|sahajjo|madad|atke|fase|फंसे|আটকে|উদ্ধার|बचाव/.test(lower)) {
    resources.add('rescue_team');
  }
  if (/boat|nouka|naav|nav|deep water|rowing|নৌকা|नाव/.test(lower) || (disasterType === 'Flood' && /stranded|submerged|trapped|roof|छत|ছাদ/.test(lower))) {
    resources.add('boat');
  }
  if (/food|hungry|ration|khabar|khana|खाना|খাবার/.test(lower)) {
    resources.add('food_supply');
  }
  if (/drinking water|clean water|thirst|paniyo|peene ka pani|পানীয় জল|पीने का पानी/.test(lower)) {
    resources.add('drinking_water');
  }
  if (/shelter|camp|homeless|evacuate|ashray|আশ্রয়|आश्रय/.test(lower)) {
    resources.add('emergency_shelter');
  }
  if (/fire|blaze|smoke|aag|agun|आग|আগুন|🔥/.test(lower)) {
    resources.add('fire_team');
    resources.add('rescue_team');
    resources.add('police_traffic');
  }
  if (/accident|crash|collision|traffic|jam/.test(lower)) {
    resources.add('police_traffic');
  }

  return Array.from(resources);
}

function deterministicExtract(rawText, messageId, injectionCheck, geminiFailedReason = null) {
  const language = detectLanguage(rawText);
  const locInfo = extractLocation(rawText);
  const { people_affected, injuries } = extractCounts(rawText);
  const disaster_type = extractDisasterType(rawText);
  const resources_needed = extractResourcesNeeded(rawText, disaster_type);

  const lower = rawText.toLowerCase();
  const hasLifeThreat = /trapped|traped|drowning|collapsed|cardiac|unconscious|bleeding|critical|life|dying|atke|fase|doob|ফাঁস|আটকে|ডুবে/.test(lower);
  const hasUrgentKeyword = /urgent|immediately|emergency|shiggir|taratari|jaldi|turant|sos|🆘/.test(lower);

  let urgency = 'Unknown';
  if (hasLifeThreat || (injuries !== null && injuries >= 2) || (people_affected !== null && people_affected >= 5 && disaster_type !== 'Unknown')) {
    urgency = 'Critical';
  } else if ((injuries !== null && injuries >= 1) || resources_needed.includes('ambulance') || resources_needed.includes('rescue_team') || disaster_type === 'Fire' || disaster_type === 'Earthquake') {
    urgency = 'High';
  } else if (disaster_type !== 'Unknown' || resources_needed.length > 0 || hasUrgentKeyword) {
    urgency = 'Medium';
  } else if (rawText.trim().length > 0) {
    urgency = 'Low';
  }

  // Confidence calculation based on concrete extracted evidence
  let confidence = 0.45;
  if (language !== 'Unknown') confidence += 0.1;
  if (locInfo.location) confidence += 0.2;
  if (disaster_type !== 'Unknown') confidence += 0.12;
  if (people_affected !== null || injuries !== null) confidence += 0.08;
  if (resources_needed.length > 0) confidence += 0.05;
  if (geminiFailedReason) confidence = Math.min(confidence, 0.65);
  if (injectionCheck.detected) confidence = Math.min(confidence, 0.35);
  confidence = Number(Math.min(0.95, Math.max(0.1, confidence)).toFixed(2));

  const suspicious = injectionCheck.detected;
  const verification_required = !locInfo.location || confidence < 0.7 || suspicious || Boolean(geminiFailedReason);

  const reasonParts = [];
  if (disaster_type !== 'Unknown') reasonParts.push(`${disaster_type} incident detected`);
  if (injuries !== null) reasonParts.push(`${injuries} injured reported`);
  if (people_affected !== null) reasonParts.push(`${people_affected} people affected`);
  if (!locInfo.location) reasonParts.push('location missing from report');
  if (suspicious) reasonParts.push('prompt injection / suspicious pattern flagged');
  if (geminiFailedReason) reasonParts.push('deterministic fallback used');

  const candidate = {
    message_id: messageId,
    language,
    location: locInfo.location,
    people_affected,
    injuries,
    resources_needed,
    urgency,
    confidence,
    reason: reasonParts.length > 0 ? reasonParts.join('; ') : 'Extracted via deterministic multilingual parser',
    suspicious,
    verification_required
  };

  const validated = validateExtractedSchema(candidate, messageId);
  return {
    extracted: validated.valid ? validated.data : candidate,
    coordinates: locInfo.coordinates,
    isKnownCoordinate: locInfo.isKnownCoordinate,
    disaster_type
  };
}

async function runExtractorAgent(rawMessage, messageId, options = {}) {
  const start = Date.now();
  const sanitized = sanitizeText(rawMessage || '');
  const injectionCheck = detectPromptInjection(sanitized);

  if (!sanitized) {
    const emptyResult = {
      message_id: messageId,
      language: 'Unknown',
      location: null,
      people_affected: null,
      injuries: null,
      resources_needed: [],
      urgency: 'Unknown',
      confidence: 0.0,
      reason: 'Empty citizen message',
      suspicious: false,
      verification_required: true
    };
    return {
      agent: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      modelUsed: 'none',
      extractionStatus: 'FAILED',
      fallbackUsed: false,
      extracted: emptyResult,
      coordinates: null,
      disaster_type: 'Unknown',
      latencyMs: Date.now() - start,
      flags: ['EMPTY_MESSAGE']
    };
  }

  let geminiResult = { success: false, fallbackRequired: true, error: 'Offline mode' };
  if (!options.offlineOnly) {
    geminiResult = await callGeminiExtraction(sanitized, messageId, options);
  }

  if (geminiResult.success) {
    const data = { ...geminiResult.data };
    if (injectionCheck.detected) {
      data.suspicious = true;
      data.verification_required = true;
    }
    const locLookup = data.location ? VERIFIED_LOCATION_COORDS[data.location.toLowerCase()] : null;
    return {
      agent: AGENT_NAME,
      promptVersion: geminiResult.promptVersion,
      modelUsed: geminiResult.modelUsed,
      extractionStatus: 'SUCCESS',
      fallbackUsed: false,
      extracted: data,
      coordinates: locLookup ? { lat: locLookup.lat, lng: locLookup.lng } : null,
      disaster_type: extractDisasterType(sanitized),
      latencyMs: Date.now() - start,
      flags: injectionCheck.detected ? ['PROMPT_INJECTION_DETECTED'] : []
    };
  }

  // Deterministic fallback (preserves original report, never invents missing fields)
  const fallback = deterministicExtract(
    sanitized,
    messageId,
    injectionCheck,
    options.offlineOnly ? null : geminiResult.error
  );

  return {
    agent: AGENT_NAME,
    promptVersion: PROMPT_VERSION,
    modelUsed: 'deterministic-multilingual-nlp',
    extractionStatus: options.offlineOnly ? 'SUCCESS' : 'FALLBACK',
    fallbackUsed: !options.offlineOnly,
    extracted: fallback.extracted,
    coordinates: fallback.coordinates,
    disaster_type: fallback.disaster_type,
    latencyMs: Date.now() - start,
    flags: [
      ...(injectionCheck.detected ? ['PROMPT_INJECTION_DETECTED'] : []),
      ...(geminiResult.error && !options.offlineOnly ? [`GEMINI_FALLBACK: ${geminiResult.error}`] : [])
    ]
  };
}

module.exports = {
  runExtractorAgent,
  detectLanguage,
  extractLocation,
  extractCounts,
  extractDisasterType,
  VERIFIED_LOCATION_COORDS,
  AGENT_NAME,
  PROMPT_VERSION
};
