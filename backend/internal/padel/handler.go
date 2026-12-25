package padel

import (
	"net/http"
	"time"

	"github.com/hash-walker/giki-wallet/internal/common"
	"github.com/hash-walker/giki-wallet/internal/middleware"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// HandleAdminWeeklySlots: GET /padel/admin/slots?start_date=2026-12-14&end_date=2026-12-20
// Access is limited by the router (PADEL_ADMIN or SUPER_ADMIN only).
func (h *Handler) HandleAdminWeeklySlots(w http.ResponseWriter, r *http.Request) {
	requestID := middleware.GetRequestID(r.Context())

	now := time.Now().In(h.service.loc)
	start, end, err := parseDateRange(
		r.URL.Query().Get("start_date"),
		r.URL.Query().Get("end_date"),
		now,
	)
	if err != nil {
		middleware.HandleError(w, err, requestID)
		return
	}

	result, err := h.service.GetWeeklySlots(r.Context(), start, end)
	if err != nil {
		middleware.HandleError(w, err, requestID)
		return
	}

	common.ResponseWithJSON(w, http.StatusOK, result, requestID)
}
