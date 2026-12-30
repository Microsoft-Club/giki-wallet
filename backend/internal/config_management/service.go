package config_management

import (
	"context"
	"fmt"
	"strconv"

	config "github.com/hash-walker/giki-wallet/internal/config_management/config_db"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	MaxTopUpAmountPaisaKey     = "MAX_TOPUP_AMOUNT_PAISA"
	PadelSlotPricePaisaKey     = "PADEL_SLOT_PRICE_PAISA"
	PadelBallPickerFeePaisaKey = "PADEL_BALL_PICKER_FEE_PAISA"
)

type Service struct {
	q *config.Queries
}

func NewService(dbPool *pgxpool.Pool) *Service {
	s := &Service{
		q: config.New(dbPool),
	}
	return s
}

// Initialize seeds default values if they don't exist
func (s *Service) Initialize(ctx context.Context) error {
	_, err := s.q.UpsertConfig(ctx, config.UpsertConfigParams{
		Key:   MaxTopUpAmountPaisaKey,
		Value: "80000",
		Description: pgtype.Text{
			String: "Maximum allowed wallet balance (in Paisas)",
			Valid:  true,
		},
	})
	return err
}

func (s *Service) GetMaxTopUpAmount(ctx context.Context) (int64, error) {
	cfg, err := s.q.GetConfig(ctx, MaxTopUpAmountPaisaKey)
	if err != nil {
		return 80000, nil // Fallback to 800 PKR
	}

	val, err := strconv.ParseInt(cfg.Value, 10, 64)
	if err != nil {
		return 80000, nil
	}

	return val, nil
}

// GetPadelPrices returns the slot price and ball picker fee in paisa. Unlike the
// top-up limit there is no fallback: it is better to refuse a booking than to
// charge a wrong price.
func (s *Service) GetPadelPrices(ctx context.Context) (slotPrice, ballPickerFee int64, err error) {
	if slotPrice, err = s.getAmount(ctx, PadelSlotPricePaisaKey); err != nil {
		return 0, 0, err
	}
	if ballPickerFee, err = s.getAmount(ctx, PadelBallPickerFeePaisaKey); err != nil {
		return 0, 0, err
	}
	return slotPrice, ballPickerFee, nil
}

func (s *Service) getAmount(ctx context.Context, key string) (int64, error) {
	cfg, err := s.q.GetConfig(ctx, key)
	if err != nil {
		return 0, fmt.Errorf("read config %s: %w", key, err)
	}
	val, err := strconv.ParseInt(cfg.Value, 10, 32)
	if err != nil || val < 0 {
		return 0, fmt.Errorf("config %s is not a valid amount: %q", key, cfg.Value)
	}
	return val, nil
}

func (s *Service) ListConfigs(ctx context.Context) ([]config.GikiWalletSystemConfig, error) {
	return s.q.ListConfigs(ctx)
}

func (s *Service) UpdateConfig(ctx context.Context, key, value string) error {
	_, err := s.q.UpdateConfig(ctx, config.UpdateConfigParams{
		Key:   key,
		Value: value,
	})
	return err
}
