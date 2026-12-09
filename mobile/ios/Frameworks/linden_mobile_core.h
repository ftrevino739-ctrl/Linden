#ifndef LINDEN_MOBILE_CORE_H
#define LINDEN_MOBILE_CORE_H

#ifdef __cplusplus
extern "C" {
#endif

char *linden_resolve_input(const char *input);
char *linden_render_search_html(const char *query, const char *provider_html);
void linden_string_free(char *value);

#ifdef __cplusplus
}
#endif

#endif
