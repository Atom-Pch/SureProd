package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestJSONEndpoints(t *testing.T) {
	mux := newMux("test")

	tests := []struct {
		name       string
		path       string
		accept     string
		wantStatus int
		wantKey    string
		wantVal    string
	}{
		{name: "root-default-json", path: "/", wantStatus: http.StatusOK, wantKey: "environment", wantVal: "test"},
		{name: "root-format-json", path: "/?format=json", accept: "text/html", wantStatus: http.StatusOK, wantKey: "environment", wantVal: "test"},
		{name: "api-always-json", path: "/api", accept: "text/html", wantStatus: http.StatusOK, wantKey: "app", wantVal: "sureprod-stub"},
		{name: "healthz", path: "/healthz", wantStatus: http.StatusOK, wantKey: "status", wantVal: "ok"},
		{name: "readyz", path: "/readyz", wantStatus: http.StatusOK, wantKey: "status", wantVal: "ready"},
		{name: "version", path: "/version", wantStatus: http.StatusOK, wantKey: "version", wantVal: "dev"},
		{name: "not-found", path: "/does-not-exist", wantStatus: http.StatusNotFound},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			if tc.accept != "" {
				req.Header.Set("Accept", tc.accept)
			}
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("GET %s: got status %d, want %d", tc.path, rec.Code, tc.wantStatus)
			}
			if tc.wantKey == "" {
				return
			}

			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
				t.Fatalf("GET %s: got Content-Type %q, want application/json", tc.path, ct)
			}

			var body map[string]string
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
				t.Fatalf("GET %s: invalid JSON: %v", tc.path, err)
			}
			if got := body[tc.wantKey]; got != tc.wantVal {
				t.Fatalf("GET %s: body[%q] = %q, want %q", tc.path, tc.wantKey, got, tc.wantVal)
			}
		})
	}
}

func TestRootHTMLPage(t *testing.T) {
	mux := newMux("dev")
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET / (HTML): got status %d, want %d", rec.Code, http.StatusOK)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Fatalf("GET / (HTML): got Content-Type %q, want text/html", ct)
	}
	if csp := rec.Header().Get("Content-Security-Policy"); csp == "" {
		t.Fatalf("GET / (HTML): missing Content-Security-Policy header")
	}
	if xfo := rec.Header().Get("X-Frame-Options"); xfo != "DENY" {
		t.Fatalf("GET / (HTML): got X-Frame-Options %q, want DENY", xfo)
	}

	body := rec.Body.String()
	for _, want := range []string{"SureProd", "sureprod-stub", "env: dev", repoURL, `property="og:title"`, `property="og:description"`} {
		if !strings.Contains(body, want) {
			t.Fatalf("GET / (HTML): body missing expected substring %q", want)
		}
	}
}

func TestLinkedInBotGetsHTMLPreview(t *testing.T) {
	mux := newMux("prod")
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("User-Agent", "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)")
	req.Header.Set("Accept", "*/*")
	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET / (LinkedInBot): got status %d, want %d", rec.Code, http.StatusOK)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Fatalf("GET / (LinkedInBot): got Content-Type %q, want text/html", ct)
	}
	if !strings.Contains(rec.Body.String(), `property="og:title"`) {
		t.Fatalf("GET / (LinkedInBot): response missing Open Graph og:title tag")
	}
}

func TestFavicons(t *testing.T) {
	mux := newMux("dev")

	for _, tc := range []struct {
		path string
		ct   string
	}{
		{path: "/favicon.png", ct: "image/png"},
		{path: "/favicon.ico", ct: "image/x-icon"},
	} {
		t.Run(tc.path, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)

			if rec.Code != http.StatusOK {
				t.Fatalf("GET %s: got status %d, want %d", tc.path, rec.Code, http.StatusOK)
			}
			if got := rec.Header().Get("Content-Type"); got != tc.ct {
				t.Fatalf("GET %s: got Content-Type %q, want %q", tc.path, got, tc.ct)
			}
			if rec.Body.Len() == 0 {
				t.Fatalf("GET %s: empty body", tc.path)
			}
		})
	}
}
