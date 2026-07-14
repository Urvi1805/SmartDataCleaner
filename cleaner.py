import pandas as pd


def analyze_data(file_path):

    df = pd.read_csv(file_path)

    return {
        "rows": df.shape[0],
        "columns": df.shape[1],
        "duplicates": int(df.duplicated().sum()),
        "missing_values": int(df.isnull().sum().sum())
    }


def clean_data(input_path, output_path):

    df = pd.read_csv(input_path)

    # Remove duplicates
    df = df.drop_duplicates()

    # Fill missing values
    df = df.fillna("Unknown")

    # Save cleaned file
    df.to_csv(output_path, index=False)

    return output_path