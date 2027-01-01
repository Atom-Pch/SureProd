package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"html/template"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

const repoURL = "https://github.com/Atom-Pch/SureProd"

var (
	version = "dev"
	commit  = "none"

	//go:embed templates/index.html
	templateFS embed.FS

	//go:embed static/favicon.png
	faviconPNG []byte

	//go:embed static/favicon.ico
	faviconICO []byte

	indexTmpl = template.Must(template.ParseFS(templateFS, "templates/index.html"))
)

type statusResponse struct {
	App         string `json:"app"`
	Version     string `json:"version"`
	Commit      string `json:"commit"`
	Environment string `json:"environment"`
	Timestamp   string `json:"timestamp"`
}

type pageData struct {
	Status      statusResponse
	ShortCommit string
	RepoURL     string
}

func currentStatus(env string) statusResponse {
	return statusResponse{
		App:         "sureprod-stub",
		Version:     version,
		Commit:      commit,
		Environment: env,
		Timestamp:   time.Now().UTC().Format(time.RFC3339),
	}
}

func shortCommit(sha string) string {
	if len(sha) > 7 {
		return sha[:7]
	}
	return sha
}

var previewBotAgents = []string{
	"linkedinbot",
	"slackbot",
	"discordbot",
	"twitterbot",
	"facebookexternalhit",
	"whatsapp",
	"telegrambot",
}

func isPreviewBot(r *http.Request) bool {
	ua := strings.ToLower(r.Header.Get("User-Agent"))
	for _, bot := range previewBotAgents {
		if strings.Contains(ua, bot) {
			return true
		}
	}
	return false
}

func wantsHTML(r *http.Request) bool {
	if r.URL.Query().Get("format") == "json" {
		return false
	}
	return strings.Contains(r.Header.Get("Accept"), "text/html") || isPreviewBot(r)
}

func newMux(env string) *http.ServeMux {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		status := currentStatus(env)
		if wantsHTML(r) {
			writeHTML(w, http.StatusOK, pageData{
				Status:      status,
				ShortCommit: shortCommit(status.Commit),
				RepoURL:     repoURL,
			})
			return
		}
		writeJSON(w, http.StatusOK, status)
	})

	mux.HandleFunc("GET /api", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, currentStatus(env))
	})

	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})

	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{
			"version": version,
			"commit":  commit,
		})
	})

	mux.HandleFunc("GET /favicon.png", func(w http.ResponseWriter, _ *http.Request) {
		writeAsset(w, "image/png", faviconPNG)
	})

	mux.HandleFunc("GET /favicon.ico", func(w http.ResponseWriter, _ *http.Request) {
		writeAsset(w, "image/x-icon", faviconICO)
	})

	return mux
}

func writeAsset(w http.ResponseWriter, contentType string, data []byte) {
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	if _, err := w.Write(data); err != nil {
		log.Printf("error writing asset response: %v", err)
	}
}

func writeHTML(w http.ResponseWriter, status int, data pageData) {
	var buf bytes.Buffer
	if err := indexTmpl.Execute(&buf, data); err != nil {
		log.Printf("error rendering HTML template: %v", err)
		http.Error(w, "internal server error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'")
	w.WriteHeader(status)
	if _, err := buf.WriteTo(w); err != nil {
		log.Printf("error writing HTML response: %v", err)
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		log.Printf("error encoding JSON response: %v", err)
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func main() {
	port := getEnv("PORT", "8080")
	env := getEnv("APP_ENV", "dev")

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           newMux(env),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Printf("sureprod-stub listening on :%s (env=%s, version=%s, commit=%s)", port, env, version, commit)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down gracefully...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
