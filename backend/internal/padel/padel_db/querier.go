// PLACEHOLDER with the same shape sqlc generates.
// Run `make sqlc-generate` in /backend to replace this folder with the real output.

package padel_db

import (
	"context"
)

type Querier interface {
	GetSlotsWithBookingsForRange(ctx context.Context, arg GetSlotsWithBookingsForRangeParams) ([]GetSlotsWithBookingsForRangeRow, error)
}

var _ Querier = (*Queries)(nil)
