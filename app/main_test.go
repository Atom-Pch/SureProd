package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestEndpoints(t *testing.T) {
	mux := newMux("test")

	tests := []struct {
		name       string
		path       string
		wantStatus int
		wantKey    string
		wantVal    string
	}{
		{name: "root", path: "/", wantStatus: http.StatusOK, wantKey: "environment", wantVal: "test"},
		{name: "healthz", path: "/healthz", wantStatus: http.StatusOK, wantKey: "status", wantVal: "ok"},
		{name: "readyz", path: "/readyz", wantStatus: http.StatusOK, wantKey: "status", wantVal: "ready"},
		{name: "version", path: "/version", wantStatus: http.StatusOK, wantKey: "version", wantVal: "dev"},
		{name: "not-found", path: "/does-not-exist", wantStatus: http.StatusNotFound},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("GET %s: got status %d, want %d", tc.path, rec.Code, tc.wantStatus)
			}
			if tc.wantKey == "" {
				return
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
