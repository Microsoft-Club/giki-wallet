
package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"log"
	"math/big"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
	"golang.org/x/crypto/bcrypt"
)

func generatePassword(length int) (string, error) {
	const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*"

	password := make([]byte, length)

	for i := range password {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		if err != nil {
			return "", err
		}
		password[i] = chars[n.Int64()]
	}

	return string(password), nil
}

func main() {
	ctx := context.Background()

	db, err := sql.Open("pgx", os.Getenv("DB_URL"))
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	// println()

	if err := db.PingContext(ctx); err != nil {
		log.Fatal(err)
	}

	email := "admin@example.com"

	password := "admin1234"

	hash, err := bcrypt.GenerateFromPassword(
		[]byte(password),
		bcrypt.DefaultCost,
	)
	if err != nil {
		log.Fatal(err)
	}

	query := `
		INSERT INTO giki_wallet.users (name, email, password_hash, user_type, phone_number, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
		ON CONFLICT (email) DO NOTHING
	`

	result, err := db.ExecContext(ctx, query, "Admin", email, string(hash), "SUPER_ADMIN","03013528600")
	if err != nil {
		log.Fatal(err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		log.Fatal(err)
	}

	if rows == 0 {
		log.Fatal("Admin email already exists")
	}

	fmt.Println("Admin created successfully!")
	fmt.Println("Email:", email)
	fmt.Println("Password:", password)
}
