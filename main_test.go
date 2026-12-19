package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandler(t *testing.T) {
	h, err := handler()
	if err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]string{
		"/": "text/html", "/sw.js": "text/javascript", "/manifest.webmanifest": "application/manifest+json",
		"/icon-192.png": "image/png", "/guide/": "text/html", "/robots.txt": "text/plain",
		"/sitemap.xml": "", "/social.jpg": "image/jpeg", "/healthz": "text/plain",
		"/client-metadata.json": "application/json", "/social/index.js": "text/javascript",
		"/vendor/atproto.js": "text/javascript", "/lexicons/dev.atrin.nightsky.observation.json": "application/json",
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), want) {
			t.Errorf("%s: %d %s", path, w.Code, w.Header().Get("Content-Type"))
		}
		tag := w.Header().Get("ETag")
		if path == "/healthz" {
			continue
		}
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("If-None-Match", tag)
		w = httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if tag == "" || w.Code != 304 {
			t.Errorf("%s: revalidation: ETag %q, %d", path, tag, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/missing", nil))
	if w.Code != 404 || w.Header().Get("ETag") != "" {
		t.Error("missing file:", w.Code)
	}
}
