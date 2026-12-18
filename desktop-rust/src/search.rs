use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use url::Url;

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(default)]
pub struct IndexedImage {
    pub alt: String,
    #[serde(rename = "imageUrl")]
    pub image_url: String,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(default)]
pub struct SearchDocument {
    pub title: String,
    pub url: String,
    pub description: String,
    pub content: String,
    pub images: Vec<IndexedImage>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LocalSearchResult {
    pub title: String,
    pub url: String,
    pub content: String,
    pub engine: &'static str,
    pub score: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub img_src: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
}

struct PreparedDocument<'a> {
    document: &'a SearchDocument,
    title_tokens: Vec<String>,
    description_tokens: Vec<String>,
    content_tokens: Vec<String>,
    title_counts: BTreeMap<String, usize>,
    description_counts: BTreeMap<String, usize>,
    content_counts: BTreeMap<String, usize>,
    all_tokens: HashSet<String>,
}

struct ScoredResult {
    score: f64,
    result: LocalSearchResult,
}

fn fold_latin_character(character: char) -> char {
    match character {
        'á' | 'à' | 'â' | 'ä' | 'ã' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
        'ç' | 'ć' | 'č' => 'c',
        'ď' | 'đ' => 'd',
        'é' | 'è' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' => 'e',
        'í' | 'ì' | 'î' | 'ï' | 'ī' | 'į' => 'i',
        'ł' => 'l',
        'ñ' | 'ń' => 'n',
        'ó' | 'ò' | 'ô' | 'ö' | 'õ' | 'ō' | 'ő' => 'o',
        'ř' | 'ŕ' => 'r',
        'š' | 'ś' => 's',
        'ť' | 'ţ' => 't',
        'ú' | 'ù' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' | 'ų' => 'u',
        'ý' | 'ÿ' => 'y',
        'ž' | 'ź' | 'ż' => 'z',
        other => other,
    }
}

fn normalize_text(value: &str) -> String {
    let mut normalized = String::with_capacity(value.len());
    let mut previous_was_separator = true;

    for character in value.chars().flat_map(char::to_lowercase) {
        if ('\u{0300}'..='\u{036f}').contains(&character) {
            continue;
        }
        let folded = fold_latin_character(character);
        if folded.is_ascii_alphanumeric() {
            normalized.push(folded);
            previous_was_separator = false;
        } else if !previous_was_separator {
            normalized.push(' ');
            previous_was_separator = true;
        }
    }

    normalized.trim().to_owned()
}

fn tokenize(value: &str) -> Vec<String> {
    normalize_text(value)
        .split_whitespace()
        .filter(|token| token.len() > 1)
        .map(str::to_owned)
        .collect()
}

fn frequencies(tokens: &[String]) -> BTreeMap<String, usize> {
    let mut counts = BTreeMap::new();
    for token in tokens {
        *counts.entry(token.clone()).or_insert(0) += 1;
    }
    counts
}

fn contains_phrase(tokens: &[String], phrase: &[String]) -> bool {
    !phrase.is_empty()
        && phrase.len() <= tokens.len()
        && tokens.windows(phrase.len()).any(|window| window == phrase)
}

fn bm25(
    field_counts: &BTreeMap<String, usize>,
    field_length: usize,
    average_length: f64,
    weight: f64,
    inverse_document_frequency: &HashMap<String, f64>,
) -> f64 {
    let mut score = 0.0;
    const K1: f64 = 1.2;
    const B: f64 = 0.68;
    let length_normalization = 1.0 - B + B * field_length as f64 / average_length.max(1.0);

    for (term, frequency) in field_counts {
        let Some(idf) = inverse_document_frequency.get(term) else {
            continue;
        };
        if *frequency == 0 {
            continue;
        }

        let term_frequency = *frequency as f64;
        score += idf * weight * (term_frequency * (K1 + 1.0))
            / (term_frequency + K1 * length_normalization);
    }

    score
}

fn generic_page_penalty(url: &str, title: &str) -> f64 {
    let mut penalty = 0.0;
    if let Ok(parsed) = Url::parse(url) {
        let depth = parsed
            .path()
            .split('/')
            .filter(|part| !part.is_empty())
            .count();
        if depth == 0 {
            penalty += 9.0;
        }
    }
    let normalized = normalize_text(title);
    if matches!(
        normalized.as_str(),
        "actualidad"
            | "news"
            | "home"
            | "inicio"
            | "portada"
            | "bbc news"
            | "bbc culture"
            | "international"
    ) {
        penalty += 8.0;
    }
    penalty
}

fn normalized_url(value: &str) -> String {
    let Ok(mut url) = Url::parse(value) else {
        return value.to_owned();
    };
    url.set_fragment(None);
    url.to_string().trim_end_matches('/').to_owned()
}

fn prepare_documents(documents: &[SearchDocument]) -> Vec<PreparedDocument<'_>> {
    documents
        .iter()
        .map(|document| {
            let title_tokens = tokenize(&document.title);
            let description_tokens = tokenize(&document.description);
            let content_tokens = tokenize(&document.content);
            let all_tokens = title_tokens
                .iter()
                .chain(description_tokens.iter())
                .chain(content_tokens.iter())
                .cloned()
                .collect();

            PreparedDocument {
                document,
                title_counts: frequencies(&title_tokens),
                description_counts: frequencies(&description_tokens),
                content_counts: frequencies(&content_tokens),
                title_tokens,
                description_tokens,
                content_tokens,
                all_tokens,
            }
        })
        .collect()
}

/// Ranks first-party Linden documents with the same field weights and relevance
/// floor used by the previous JavaScript implementation.
pub fn rank_local_documents(
    query: &str,
    documents: &[SearchDocument],
    images_only: bool,
    limit: usize,
) -> Vec<LocalSearchResult> {
    let normalized_query = normalize_text(query);
    let mut terms = Vec::new();
    let mut unique_terms = HashSet::new();
    for term in tokenize(query) {
        if unique_terms.insert(term.clone()) {
            terms.push(term);
        }
    }

    if terms.is_empty() || documents.is_empty() {
        return Vec::new();
    }

    let prepared = prepare_documents(documents);
    let mut document_frequency = HashMap::new();
    for term in &terms {
        document_frequency.insert(term.clone(), 0_usize);
    }

    for entry in &prepared {
        for term in &terms {
            if entry.all_tokens.contains(term) {
                *document_frequency.entry(term.clone()).or_insert(0) += 1;
            }
        }
    }

    let total_documents = prepared.len() as f64;
    let inverse_document_frequency: HashMap<String, f64> = terms
        .iter()
        .map(|term| {
            let frequency = *document_frequency.get(term).unwrap_or(&0) as f64;
            let inverse = (1.0 + (total_documents - frequency + 0.5) / (frequency + 0.5)).ln();
            (term.clone(), inverse)
        })
        .collect();

    let average_title_length = prepared
        .iter()
        .map(|entry| entry.title_tokens.len())
        .sum::<usize>() as f64
        / total_documents;
    let average_description_length = prepared
        .iter()
        .map(|entry| entry.description_tokens.len())
        .sum::<usize>() as f64
        / total_documents;
    let average_content_length = prepared
        .iter()
        .map(|entry| entry.content_tokens.len())
        .sum::<usize>() as f64
        / total_documents;

    let mut ranked = Vec::new();

    for entry in &prepared {
        let matched_terms: Vec<&String> = terms
            .iter()
            .filter(|term| entry.all_tokens.contains(*term))
            .collect();
        if matched_terms.is_empty() {
            continue;
        }

        let term_idf: HashMap<String, f64> = matched_terms
            .iter()
            .filter_map(|term| {
                inverse_document_frequency
                    .get(*term)
                    .map(|score| ((*term).clone(), *score))
            })
            .collect();

        let mut score = bm25(
            &entry.title_counts,
            entry.title_tokens.len(),
            average_title_length,
            7.0,
            &term_idf,
        ) + bm25(
            &entry.description_counts,
            entry.description_tokens.len(),
            average_description_length,
            3.2,
            &term_idf,
        ) + bm25(
            &entry.content_counts,
            entry.content_tokens.len(),
            average_content_length,
            0.75,
            &term_idf,
        );

        score += matched_terms.len() as f64 / terms.len() as f64 * 0.75;
        if contains_phrase(&entry.title_tokens, &terms) {
            score += 11.0;
        }
        if contains_phrase(&entry.description_tokens, &terms) {
            score += 4.5;
        }
        if contains_phrase(&entry.content_tokens, &terms) {
            score += 0.35;
        }
        if entry.title_tokens.join(" ") == normalized_query {
            score += 6.0;
        }
        score -= generic_page_penalty(&entry.document.url, &entry.document.title);

        let document = entry.document;
        if !images_only {
            let title = if document.title.is_empty() {
                if document.url.is_empty() {
                    "Resultado".to_owned()
                } else {
                    document.url.clone()
                }
            } else {
                document.title.clone()
            };
            let description = if document.description.is_empty() {
                &document.content
            } else {
                &document.description
            };

            ranked.push(ScoredResult {
                score,
                result: LocalSearchResult {
                    title,
                    url: document.url.clone(),
                    content: description.chars().take(450).collect(),
                    engine: "Linden Index",
                    score,
                    img_src: None,
                    thumbnail: None,
                },
            });
            continue;
        }

        for image in &document.images {
            let label = if image.alt.is_empty() {
                &document.title
            } else {
                &image.alt
            };
            let label_tokens = tokenize(label);
            let image_matches = terms
                .iter()
                .filter(|term| label_tokens.contains(*term))
                .count();
            if image_matches == 0 || image.image_url.is_empty() {
                continue;
            }

            let image_score = score
                + image_matches as f64 * 2.5
                + if contains_phrase(&label_tokens, &terms) {
                    4.0
                } else {
                    0.0
                };
            let title = if label.is_empty() {
                "Imagen".to_owned()
            } else {
                label.clone()
            };

            ranked.push(ScoredResult {
                score: image_score,
                result: LocalSearchResult {
                    title,
                    url: document.url.clone(),
                    content: String::new(),
                    engine: "Linden Index",
                    score: image_score,
                    img_src: Some(image.image_url.clone()),
                    thumbnail: Some(image.image_url.clone()),
                },
            });
        }
    }

    ranked.sort_by(|left, right| {
        right
            .score
            .total_cmp(&left.score)
            .then_with(|| left.result.title.cmp(&right.result.title))
    });
    let Some(best) = ranked.first() else {
        return Vec::new();
    };

    let cutoff = 0.85_f64.max(best.score * 0.16);
    let mut seen = HashSet::new();
    let mut results = Vec::new();
    for entry in ranked {
        if entry.score < cutoff {
            continue;
        }

        let mut key = normalized_url(&entry.result.url);
        if images_only {
            key.push('|');
            key.push_str(
                &entry
                    .result
                    .img_src
                    .as_deref()
                    .map(normalized_url)
                    .unwrap_or_default(),
            );
        }

        if !key.is_empty() && seen.insert(key) {
            results.push(entry.result);
        }
        if results.len() >= limit.max(1) {
            break;
        }
    }

    results
}

#[cfg(test)]
mod tests {
    use super::*;

    fn document(title: &str, url: &str, description: &str, content: &str) -> SearchDocument {
        SearchDocument {
            title: title.into(),
            url: url.into(),
            description: description.into(),
            content: content.into(),
            images: Vec::new(),
        }
    }

    #[test]
    fn hola_query_returns_only_matching_linden_index_documents() {
        let documents = [document(
            "Hola, mundo",
            "https://example.test/hola",
            "Página de prueba del índice propio de Linden",
            "Hola desde el índice local de Linden.",
        )];

        let results = rank_local_documents("hola", &documents, false, 30);

        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "Hola, mundo");
        assert_eq!(results[0].url, "https://example.test/hola");
        assert_eq!(results[0].engine, "Linden Index");
    }

    #[test]
    fn spanish_accents_match_unaccented_queries() {
        let documents = [document(
            "Búsqueda privada",
            "https://example.test/privacy",
            "Navegación sin rastreo",
            "",
        )];

        let results = rank_local_documents("busqueda privada", &documents, false, 8);

        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "Búsqueda privada");
    }

    #[test]
    fn title_matches_rank_above_body_only_matches() {
        let documents = [
            document(
                "Privacidad en el navegador",
                "https://example.test/title",
                "Configuración y seguridad",
                "",
            ),
            document(
                "Guía de navegación",
                "https://example.test/body",
                "Información general",
                "La privacidad del navegador depende de los ajustes de privacidad.",
            ),
        ];

        let results = rank_local_documents("privacidad navegador", &documents, false, 8);

        assert_eq!(results.len(), 2);
        assert_eq!(results[0].url, "https://example.test/title");
    }

    #[test]
    fn image_search_matches_image_alt_text() {
        let mut source = document(
            "Galería de gato naranja",
            "https://example.test/page",
            "Fotografía de naturaleza",
            "",
        );
        source.images.extend([
            IndexedImage {
                alt: "gato naranja".into(),
                image_url: "https://images.example.test/cat.webp".into(),
            },
            IndexedImage {
                alt: "perro".into(),
                image_url: "https://images.example.test/dog.webp".into(),
            },
        ]);

        let results = rank_local_documents("gato naranja", &[source], true, 8);

        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "gato naranja");
        assert_eq!(
            results[0].img_src.as_deref(),
            Some("https://images.example.test/cat.webp")
        );
    }

    #[test]
    fn duplicate_page_fragments_are_returned_once() {
        let documents = [
            document(
                "Linden Browser",
                "https://example.test/linden#overview",
                "Navegador Gecko",
                "",
            ),
            document(
                "Linden Browser",
                "https://example.test/linden#download",
                "Navegador Gecko",
                "",
            ),
        ];

        let results = rank_local_documents("linden browser", &documents, false, 8);

        assert_eq!(results.len(), 1);
    }

    #[test]
    fn empty_queries_and_nonmatching_documents_return_no_results() {
        let documents = [document(
            "Gecko",
            "https://example.test/gecko",
            "Motor de navegador",
            "",
        )];

        assert!(rank_local_documents("   ", &documents, false, 8).is_empty());
        assert!(rank_local_documents("linden", &documents, false, 8).is_empty());
    }

    #[test]
    fn result_limit_is_never_zero() {
        let documents = [document(
            "Linden Browser",
            "https://example.test/linden",
            "Navegador Gecko",
            "",
        )];

        let results = rank_local_documents("linden browser", &documents, false, 0);

        assert_eq!(results.len(), 1);
    }
}
