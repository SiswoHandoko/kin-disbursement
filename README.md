# KIN Disbursement Script

Batch ERC-20 token transfer script for BSC-compatible networks.
This project sends tokens from one sender wallet (from `.env`) to multiple recipient wallets listed in `input/list.csv`.

## Features

- Read sender credentials and network settings from `.env`
- Read recipients and token amounts from `input/list.csv`
- Send transfers sequentially using `ethers`
- Save result files to `output/`:
  - `list_output.csv` (full rows + tx hash + status + error)
  - `tx_hashes_<timestamp>.csv` (tx hash summary)

## Prerequisites

- Node.js 18+ (recommended)
- NPM
- A funded sender wallet on the target network
- Correct token contract address and RPC URL

## Installation

```bash
npm install
```

## Environment Setup

Create a `.env` file in the project root (or copy from `.env.example`) and fill in:

```env
PRIVATE_KEY=your_private_key_without_quotes
KIN_TOKEN_ADDRESS=0xYourTokenContractAddress
RPC=https://your-rpc-url
```

### Environment Variables

- `PRIVATE_KEY`: Private key of the sender wallet
- `KIN_TOKEN_ADDRESS`: ERC-20 token contract address
- `RPC`: RPC endpoint for your target network (BSC mainnet/testnet or compatible)

## Input File Format

Prepare `input/list.csv` with this header:

```csv
no,wallet_address,amount
1,0xRecipientAddress1,10
2,0xRecipientAddress2,20.5
```

### Notes

- `wallet_address` must be a valid EVM address
- `amount` is in human-readable token units (not wei)
- The script reads token decimals from the contract automatically

## Run the Script

```bash
npm run send
```

or:

```bash
node send-token.js
```

## Output Files

After running, check the `output/` folder:

- `list_output.csv`: original input columns plus:
  - `tx_hash`
  - `status` (`success` or `failed`)
  - `error_message`
- `tx_hashes_<timestamp>.csv`: compact transfer result list

## Important Safety Notes

- Never commit your real `.env` file to Git
- Test with a small amount first
- Ensure the sender wallet has:
  - enough token balance
  - enough native coin balance for gas
- Double-check recipient addresses before running

## Common Errors

- `ENV ... is not set in .env file`
  - One or more required environment variables are missing
- `wallet_address is invalid`
  - A recipient address in CSV is malformed
- `amount must be greater than 0`
  - CSV amount is empty/zero/invalid
