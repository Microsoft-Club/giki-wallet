-- +goose Up

CREATE SCHEMA IF NOT EXISTS giki_padel;

CREATE TABLE giki_padel.paddle_slots (
    slot_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    slot_date DATE NOT NULL,
    availability_status VARCHAR(20) NOT NULL DEFAULT 'FREE'
        CHECK (availability_status IN ('BOOKED', 'FREE')),
    CONSTRAINT check_slot_time_range CHECK (end_time > start_time)
);

CREATE TABLE giki_padel.paddle_booking (
    booking_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    paddle_slot_id UUID NOT NULL,
    user_id UUID NOT NULL,
    ball_picker BOOLEAN NOT NULL DEFAULT FALSE,
    payment DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    society_name TEXT NULL,
    is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_paddle_booking_slot
        FOREIGN KEY (paddle_slot_id) REFERENCES giki_padel.paddle_slots(slot_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_paddle_booking_user
        FOREIGN KEY (user_id) REFERENCES giki_wallet.users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
);

ALTER TABLE giki_wallet.transactions ADD COLUMN tag VARCHAR(20) DEFAULT 'TRANSPORT' CHECK (tag IN ('TRANSPORT', 'PADDLE'));