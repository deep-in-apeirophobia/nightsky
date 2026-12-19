package main

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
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

func get(t *testing.T, h http.Handler, path string, headers ...string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest("GET", path, nil)
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestGzip(t *testing.T) {
	h, err := handler()
	if err != nil {
		t.Fatal(err)
	}
	for path, kind := range map[string]string{
		"/": "text/html", "/guide/": "text/html", "/vendor/atproto.js": "text/javascript",
		"/social/index.js": "text/javascript", "/sw.js": "text/javascript",
	} {
		plain := get(t, h, path)
		if plain.Code != 200 || plain.Header().Get("Content-Encoding") != "" {
			t.Fatalf("%s without Accept-Encoding: %d, encoding %q", path, plain.Code, plain.Header().Get("Content-Encoding"))
		}
		packed := get(t, h, path, "Accept-Encoding", "br;q=1.0, gzip;q=0.8")
		hd := packed.Header()
		if packed.Code != 200 || hd.Get("Content-Encoding") != "gzip" || !strings.HasPrefix(hd.Get("Content-Type"), kind) {
			t.Fatalf("%s: %d, encoding %q, type %q", path, packed.Code, hd.Get("Content-Encoding"), hd.Get("Content-Type"))
		}
		if hd.Get("Content-Length") != strconv.Itoa(packed.Body.Len()) || packed.Body.Len() >= plain.Body.Len() {
			t.Errorf("%s: length %s, %d bytes packed, %d plain", path, hd.Get("Content-Length"), packed.Body.Len(), plain.Body.Len())
		}
		for _, w := range []*httptest.ResponseRecorder{plain, packed} {
			if w.Header().Get("Vary") != "Accept-Encoding" || w.Header().Get("Cache-Control") != "no-cache" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Errorf("%s: headers %v", path, w.Header())
			}
		}
		zr, err := gzip.NewReader(packed.Body)
		if err != nil {
			t.Fatal(path, err)
		}
		body, err := io.ReadAll(zr)
		if err != nil || !bytes.Equal(body, plain.Body.Bytes()) {
			t.Errorf("%s: the compressed body does not unpack to the file (%v)", path, err)
		}
		// Each form has its own validator, and only its own revalidates.
		tag, gzTag := plain.Header().Get("ETag"), hd.Get("ETag")
		if tag == "" || gzTag == "" || tag == gzTag {
			t.Errorf("%s: ETags %q and %q", path, tag, gzTag)
		}
		if w := get(t, h, path, "Accept-Encoding", "gzip", "If-None-Match", gzTag); w.Code != 304 || w.Body.Len() != 0 || w.Header().Get("ETag") != gzTag {
			t.Errorf("%s: compressed revalidation: %d", path, w.Code)
		}
		if w := get(t, h, path, "Accept-Encoding", "gzip", "If-None-Match", tag); w.Code != 200 {
			t.Errorf("%s: the plain ETag revalidated the compressed form: %d", path, w.Code)
		}
		if w := get(t, h, path, "If-None-Match", gzTag); w.Code != 200 {
			t.Errorf("%s: the compressed ETag revalidated the plain form: %d", path, w.Code)
		}
	}
	// Refused or unknown codings get the file as it is.
	for _, accept := range []string{"gzip;q=0", "identity", "br", "*;q=0", "gzip;q=0, *"} {
		if w := get(t, h, "/", "Accept-Encoding", accept); w.Code != 200 || w.Header().Get("Content-Encoding") != "" {
			t.Errorf("Accept-Encoding %q: encoding %q", accept, w.Header().Get("Content-Encoding"))
		}
	}
	for _, accept := range []string{"gzip", "GZIP", "deflate, gzip;q=0.5", "*", "x-gzip", "gzip; q=1"} {
		if w := get(t, h, "/", "Accept-Encoding", accept); w.Header().Get("Content-Encoding") != "gzip" {
			t.Errorf("Accept-Encoding %q: not compressed", accept)
		}
	}
	// Images, tiny files, the health check and redirects are left alone.
	for _, path := range []string{"/icon-192.png", "/social.jpg", "/robots.txt", "/healthz", "/missing"} {
		if w := get(t, h, path, "Accept-Encoding", "gzip"); w.Header().Get("Content-Encoding") != "" {
			t.Errorf("%s: compressed", path)
		}
	}
	if w := get(t, h, "/icon-192.png", "Accept-Encoding", "gzip"); w.Header().Get("Vary") != "" {
		t.Error("an image varies by encoding")
	}
	if w := get(t, h, "/healthz", "Accept-Encoding", "gzip"); w.Code != 200 || w.Body.String() != "ok\n" {
		t.Errorf("healthz: %d %q", w.Code, w.Body.String())
	}
	if w := get(t, h, "/index.html", "Accept-Encoding", "gzip"); w.Code != 301 || w.Header().Get("Location") != "./" {
		t.Errorf("/index.html: %d to %q", w.Code, w.Header().Get("Location"))
	}
	// A HEAD request describes the compressed form without sending it.
	r := httptest.NewRequest("HEAD", "/", nil)
	r.Header.Set("Accept-Encoding", "gzip")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 200 || w.Body.Len() != 0 || w.Header().Get("Content-Encoding") != "gzip" {
		t.Errorf("HEAD /: %d, %d bytes", w.Code, w.Body.Len())
	}
}
