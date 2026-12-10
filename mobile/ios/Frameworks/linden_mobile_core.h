#ifndef LINDEN_MOBILE_CORE_H
#define LINDEN_MOBILE_CORE_H

#ifdef __cplusplus
extern "C" {
#endif

char *linden_resolve_input(const char *input);
char *linden_render_search_html(const char *query, const char *provider_html);
char *linden_history_record(const char *path, const char *url, const char *title);
char *linden_history_list(const char *path);
char *linden_history_clear(const char *path);
char *linden_bookmark_add(const char *path, const char *url, const char *title);
char *linden_bookmark_list(const char *path);
char *linden_bookmark_remove(const char *path, const char *url);
void linden_string_free(char *value);

#ifdef __cplusplus
}
#endif

#endif
